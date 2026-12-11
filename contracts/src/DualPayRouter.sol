// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC3009} from "./interfaces/IERC3009.sol";

/// @title DualPayRouter
/// @notice Non-custodial invoice settlement in a single ERC-20 (tUSD8 on QDay Aevum).
///
/// Invoices are created off-chain. The DualPay server signs an EIP-712 voucher over
/// (id, merchant, amount, expiry); the router only settles invoices carrying a valid
/// voucher, so an invoice cannot be forged and its merchant, amount or expiry cannot
/// be altered. Funds move payer -> merchant inside one transaction and the router
/// never keeps a balance.
contract DualPayRouter is EIP712, Ownable2Step {
    using SafeERC20 for IERC20;

    struct Invoice {
        bytes32 id;
        address merchant;
        uint256 amount;
        uint64 expiry; // unix seconds; the invoice is payable while block.timestamp <= expiry
    }

    struct Payment {
        address payer;
        address merchant;
        uint128 amount;
        uint128 refunded;
    }

    bytes32 public constant INVOICE_TYPEHASH =
        keccak256("Invoice(bytes32 id,address merchant,uint256 amount,uint64 expiry)");

    bytes32 public constant REFUND_OPERATOR_TYPEHASH =
        keccak256("RefundOperator(address merchant,address operator,bool allowed,uint256 nonce,uint256 deadline)");

    IERC20 public immutable token;

    /// @notice Key the DualPay server uses to sign invoice vouchers.
    address public voucherSigner;

    mapping(bytes32 invoiceId => Payment) private _payments;

    /// @notice Accounts a merchant lets call `refund` on its behalf. The refund still
    ///         comes out of the merchant's own balance and allowance, and can only go
    ///         to the original payer.
    mapping(address merchant => mapping(address operator => bool)) public isRefundOperator;

    /// @notice Next nonce a merchant signs into a RefundOperator authorization.
    mapping(address merchant => uint256) public nonces;

    event InvoicePaid(bytes32 indexed invoiceId, address indexed merchant, address indexed payer, uint256 amount);
    event InvoiceRefunded(bytes32 indexed invoiceId, address indexed merchant, address indexed payer, uint256 amount);
    event VoucherSignerChanged(address indexed previousSigner, address indexed newSigner);
    event RefundOperatorSet(address indexed merchant, address indexed operator, bool allowed);

    error ZeroAddress();
    error ZeroAmount();
    error AmountTooLarge();
    error InvalidVoucher();
    error InvoiceExpired(uint64 expiry);
    error InvoiceAlreadyPaid(bytes32 invoiceId);
    error InvoiceNotPaid(bytes32 invoiceId);
    error NotMerchantOrOperator();
    error RefundExceedsPayment(uint256 requested, uint256 refundable);
    error SignatureExpired(uint256 deadline);
    error InvalidSignature();

    constructor(IERC20 token_, address voucherSigner_, address owner_) EIP712("DualPayRouter", "1") Ownable(owner_) {
        if (address(token_) == address(0) || voucherSigner_ == address(0)) revert ZeroAddress();
        token = token_;
        voucherSigner = voucherSigner_;
        emit VoucherSignerChanged(address(0), voucherSigner_);
    }

    // ------------------------------------------------------------------ pay

    /// @notice Pay an invoice from the caller's balance. Needs a prior `approve`.
    function pay(Invoice calldata invoice, bytes calldata voucher) external {
        _settle(invoice, voucher, msg.sender);
        token.safeTransferFrom(msg.sender, invoice.merchant, invoice.amount);
    }

    /// @notice Pay an invoice with one EIP-3009 signature from `payer`; anyone may relay it.
    /// @dev The payer signs ReceiveWithAuthorization(from = payer, to = this router,
    ///      value = invoice.amount, nonce = invoiceDigest(invoice)). Using the invoice
    ///      digest as the nonce ties the signature to this exact invoice, so a relayer
    ///      cannot spend it on a different invoice of the same amount.
    function payWithAuthorization(
        Invoice calldata invoice,
        bytes calldata voucher,
        address payer,
        uint256 validAfter,
        uint256 validBefore,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        bytes32 digest = _settle(invoice, voucher, payer);
        IERC3009(address(token))
            .receiveWithAuthorization(payer, address(this), invoice.amount, validAfter, validBefore, digest, v, r, s);
        token.safeTransfer(invoice.merchant, invoice.amount);
    }

    /// @dev Checks and state changes shared by both pay paths. Runs before any token call.
    function _settle(Invoice calldata invoice, bytes calldata voucher, address payer) private returns (bytes32 digest) {
        if (invoice.amount == 0) revert ZeroAmount();
        if (invoice.amount > type(uint128).max) revert AmountTooLarge();
        if (block.timestamp > invoice.expiry) revert InvoiceExpired(invoice.expiry);
        if (_payments[invoice.id].payer != address(0)) revert InvoiceAlreadyPaid(invoice.id);

        digest = invoiceDigest(invoice);
        (address recovered, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, voucher);
        if (err != ECDSA.RecoverError.NoError || recovered != voucherSigner) revert InvalidVoucher();

        _payments[invoice.id] =
            Payment({payer: payer, merchant: invoice.merchant, amount: uint128(invoice.amount), refunded: 0});
        emit InvoicePaid(invoice.id, invoice.merchant, payer, invoice.amount);
    }

    // --------------------------------------------------------------- refund

    /// @notice Refund a paid invoice in full, back to the original payer.
    function refund(bytes32 invoiceId) external {
        Payment storage p = _payments[invoiceId];
        _refund(invoiceId, p, p.amount - p.refunded);
    }

    /// @notice Refund part of a paid invoice. Partial refunds add up to at most the amount paid.
    function refund(bytes32 invoiceId, uint256 amount) external {
        _refund(invoiceId, _payments[invoiceId], amount);
    }

    function _refund(bytes32 invoiceId, Payment storage p, uint256 amount) private {
        address merchant = p.merchant;
        address payer = p.payer;
        if (payer == address(0)) revert InvoiceNotPaid(invoiceId);
        if (msg.sender != merchant && !isRefundOperator[merchant][msg.sender]) revert NotMerchantOrOperator();
        uint256 refundable = p.amount - p.refunded;
        if (amount == 0) revert ZeroAmount();
        if (amount > refundable) revert RefundExceedsPayment(amount, refundable);

        // amount <= refundable <= type(uint128).max, checked above
        // forge-lint: disable-next-line(unsafe-typecast)
        p.refunded += uint128(amount);
        emit InvoiceRefunded(invoiceId, merchant, payer, amount);
        token.safeTransferFrom(merchant, payer, amount);
    }

    /// @notice Let `operator` trigger refunds for the caller's invoices (or stop it).
    function setRefundOperator(address operator, bool allowed) external {
        _setRefundOperator(msg.sender, operator, allowed);
    }

    /// @notice Same as `setRefundOperator`, authorised by the merchant's EIP-712 signature so
    ///         anyone (the DualPay relayer) can submit it and the merchant needs no gas.
    /// @dev The merchant signs RefundOperator(merchant, operator, allowed, nonces[merchant], deadline).
    ///      Accepts ECDSA signatures from accounts and ERC-1271 signatures from contract wallets.
    function setRefundOperatorWithSig(
        address merchant,
        address operator,
        bool allowed,
        uint256 deadline,
        bytes calldata signature
    ) external {
        if (block.timestamp > deadline) revert SignatureExpired(deadline);
        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(REFUND_OPERATOR_TYPEHASH, merchant, operator, allowed, nonces[merchant]++, deadline))
        );
        if (!SignatureChecker.isValidSignatureNow(merchant, digest, signature)) revert InvalidSignature();
        _setRefundOperator(merchant, operator, allowed);
    }

    function _setRefundOperator(address merchant, address operator, bool allowed) private {
        if (operator == address(0)) revert ZeroAddress();
        isRefundOperator[merchant][operator] = allowed;
        emit RefundOperatorSet(merchant, operator, allowed);
    }

    // ---------------------------------------------------------------- admin

    function setVoucherSigner(address newSigner) external onlyOwner {
        if (newSigner == address(0)) revert ZeroAddress();
        emit VoucherSignerChanged(voucherSigner, newSigner);
        voucherSigner = newSigner;
    }

    // ---------------------------------------------------------------- views

    /// @notice EIP-712 digest the voucher signer signs for `invoice`.
    function invoiceDigest(Invoice calldata invoice) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(abi.encode(INVOICE_TYPEHASH, invoice.id, invoice.merchant, invoice.amount, invoice.expiry))
        );
    }

    function payments(bytes32 invoiceId) external view returns (Payment memory) {
        return _payments[invoiceId];
    }

    function isPaid(bytes32 invoiceId) external view returns (bool) {
        return _payments[invoiceId].payer != address(0);
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}
