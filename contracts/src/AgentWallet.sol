// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {DualPayRouter} from "./DualPayRouter.sol";

/// @title AgentWallet
/// @notice A wallet an owner funds for an AI agent. The agent key can do exactly one
///         thing: pay DualPay invoices, within limits enforced here on-chain.
///
/// Policy: per-payment cap, rolling 24-hour limit, merchant allowlist, expiry, and
/// owner-only revoke. The agent key cannot transfer tokens, approve spenders or change
/// the policy; only the owner can withdraw.
contract AgentWallet is EIP712 {
    using SafeERC20 for IERC20;

    /// @dev Spend is tracked in 24 one-hour buckets, so the "rolling day" is the current
    ///      hour plus the 23 before it (a 23-24 hour window).
    uint256 private constant BUCKETS = 24;
    uint256 private constant BUCKET_SECONDS = 1 hours;

    struct Bucket {
        uint64 hour; // unix time / 1 hour
        uint128 spent;
    }

    bytes32 public constant PAY_INTENT_TYPEHASH = keccak256("PayIntent(bytes32 invoiceDigest)");

    IERC20 public immutable token;
    DualPayRouter public immutable router;

    address public owner;
    address public agent;
    uint128 public perPaymentCap;
    uint128 public dailyLimit;
    uint64 public expiresAt;
    bool public revoked;

    mapping(address merchant => bool) public isMerchantAllowed;
    /// @dev Enumerable copy of the allowlist, so it can be read without scanning events.
    address[] private _merchants;
    Bucket[BUCKETS] private _buckets;

    event AgentPayment(bytes32 indexed invoiceId, address indexed merchant, uint256 amount);
    event LimitsChanged(uint128 perPaymentCap, uint128 dailyLimit, uint64 expiresAt);
    event MerchantAllowed(address indexed merchant, bool allowed);
    event AgentChanged(address indexed agent);
    event Revoked();
    event Withdrawn(address indexed to, uint256 amount);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error NotAgent();
    error ZeroAddress();
    error AgentRevoked();
    error WalletExpired(uint64 expiresAt);
    error MerchantNotAllowed(address merchant);
    error OverPerPaymentCap(uint256 amount, uint256 cap);
    error OverDailyLimit(uint256 amount, uint256 remaining);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(
        address owner_,
        address agent_,
        DualPayRouter router_,
        uint128 perPaymentCap_,
        uint128 dailyLimit_,
        uint64 expiresAt_,
        address[] memory merchants
    ) EIP712("DualPayAgentWallet", "1") {
        if (owner_ == address(0) || agent_ == address(0) || address(router_) == address(0)) {
            revert ZeroAddress();
        }
        owner = owner_;
        agent = agent_;
        router = router_;
        token = router_.token();
        perPaymentCap = perPaymentCap_;
        dailyLimit = dailyLimit_;
        expiresAt = expiresAt_;
        emit OwnershipTransferred(address(0), owner_);
        emit AgentChanged(agent_);
        emit LimitsChanged(perPaymentCap_, dailyLimit_, expiresAt_);
        for (uint256 i = 0; i < merchants.length; i++) {
            _setMerchantAllowed(merchants[i], true);
        }
    }

    // ------------------------------------------------------------- agent

    /// @notice Pay an invoice. Called by the agent key, which pays the gas.
    function pay(DualPayRouter.Invoice calldata invoice, bytes calldata voucher) external {
        if (msg.sender != agent) revert NotAgent();
        _pay(invoice, voucher);
    }

    /// @notice Pay an invoice on the agent's signature; anyone may relay it, so the agent
    ///         needs no gas. The agent signs PayIntent(router.invoiceDigest(invoice)).
    ///         No nonce is needed: the router settles each invoice at most once.
    function payWithSignature(
        DualPayRouter.Invoice calldata invoice,
        bytes calldata voucher,
        bytes calldata agentSignature
    ) external {
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(payIntentDigest(invoice), agentSignature);
        if (err != ECDSA.RecoverError.NoError || signer != agent) revert NotAgent();
        _pay(invoice, voucher);
    }

    function _pay(DualPayRouter.Invoice calldata invoice, bytes calldata voucher) private {
        if (revoked) revert AgentRevoked();
        if (block.timestamp > expiresAt) revert WalletExpired(expiresAt);
        if (!isMerchantAllowed[invoice.merchant]) revert MerchantNotAllowed(invoice.merchant);
        if (invoice.amount > perPaymentCap) revert OverPerPaymentCap(invoice.amount, perPaymentCap);
        uint256 spent = spentLast24h();
        uint256 remaining = dailyLimit > spent ? dailyLimit - spent : 0;
        if (invoice.amount > remaining) revert OverDailyLimit(invoice.amount, remaining);

        uint64 hour = uint64(block.timestamp / BUCKET_SECONDS);
        Bucket storage bucket = _buckets[hour % BUCKETS];
        if (bucket.hour != hour) {
            bucket.hour = hour;
            bucket.spent = 0;
        }
        // amount <= perPaymentCap <= type(uint128).max, checked above
        // forge-lint: disable-next-line(unsafe-typecast)
        bucket.spent += uint128(invoice.amount);

        emit AgentPayment(invoice.id, invoice.merchant, invoice.amount);
        // Exact approval, fully consumed by router.pay in the same call.
        token.forceApprove(address(router), invoice.amount);
        router.pay(invoice, voucher);
    }

    // ------------------------------------------------------------- owner

    function setLimits(uint128 perPaymentCap_, uint128 dailyLimit_, uint64 expiresAt_) external onlyOwner {
        perPaymentCap = perPaymentCap_;
        dailyLimit = dailyLimit_;
        expiresAt = expiresAt_;
        emit LimitsChanged(perPaymentCap_, dailyLimit_, expiresAt_);
    }

    function setMerchantAllowed(address merchant, bool allowed) external onlyOwner {
        _setMerchantAllowed(merchant, allowed);
    }

    function _setMerchantAllowed(address merchant, bool allowed) private {
        if (isMerchantAllowed[merchant] == allowed) return;
        isMerchantAllowed[merchant] = allowed;
        if (allowed) {
            _merchants.push(merchant);
        } else {
            uint256 last = _merchants.length - 1;
            for (uint256 i = 0; i <= last; i++) {
                if (_merchants[i] == merchant) {
                    _merchants[i] = _merchants[last];
                    _merchants.pop();
                    break;
                }
            }
        }
        emit MerchantAllowed(merchant, allowed);
    }

    /// @notice Stop the agent key from spending. Takes effect immediately.
    function revoke() external onlyOwner {
        revoked = true;
        emit Revoked();
    }

    /// @notice Install a new agent key. This is the only way to lift a revoke.
    function setAgent(address newAgent) external onlyOwner {
        if (newAgent == address(0)) revert ZeroAddress();
        agent = newAgent;
        revoked = false;
        emit AgentChanged(newAgent);
    }

    function withdraw(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        emit Withdrawn(to, amount);
        token.safeTransfer(to, amount);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    // ------------------------------------------------------------- views

    /// @notice Total paid in the current hour and the 23 hours before it.
    function spentLast24h() public view returns (uint256 total) {
        uint256 hour = block.timestamp / BUCKET_SECONDS;
        for (uint256 i = 0; i < BUCKETS; i++) {
            Bucket storage bucket = _buckets[i];
            if (bucket.hour + BUCKETS > hour) total += bucket.spent;
        }
    }

    /// @notice How much the agent can still spend right now under the daily limit.
    function remainingDaily() external view returns (uint256) {
        uint256 spent = spentLast24h();
        return dailyLimit > spent ? dailyLimit - spent : 0;
    }

    /// @notice Every merchant the agent may currently pay.
    function allowedMerchants() external view returns (address[] memory) {
        return _merchants;
    }

    function balance() external view returns (uint256) {
        return token.balanceOf(address(this));
    }

    /// @notice Whether the agent key can currently pay at all.
    function isActive() external view returns (bool) {
        return !revoked && block.timestamp <= expiresAt;
    }

    /// @notice EIP-712 digest the agent signs to authorise a relayed payment of `invoice`.
    function payIntentDigest(DualPayRouter.Invoice calldata invoice) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(PAY_INTENT_TYPEHASH, router.invoiceDigest(invoice))));
    }
}

/// @notice Deploys AgentWallets owned by the caller and keeps a per-owner list of them.
contract AgentWalletFactory {
    DualPayRouter public immutable router;
    mapping(address owner => address[]) private _wallets;

    event WalletCreated(address indexed owner, address indexed wallet, address indexed agent);

    constructor(DualPayRouter router_) {
        router = router_;
    }

    function createWallet(
        address agent,
        uint128 perPaymentCap,
        uint128 dailyLimit,
        uint64 expiresAt,
        address[] calldata merchants
    ) external returns (AgentWallet wallet) {
        wallet = new AgentWallet(msg.sender, agent, router, perPaymentCap, dailyLimit, expiresAt, merchants);
        _wallets[msg.sender].push(address(wallet));
        emit WalletCreated(msg.sender, address(wallet), agent);
    }

    function walletsOf(address owner) external view returns (address[] memory) {
        return _wallets[owner];
    }
}
