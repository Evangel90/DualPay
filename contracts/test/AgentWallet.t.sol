// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {DualPayRouter} from "../src/DualPayRouter.sol";
import {AgentWallet, AgentWalletFactory} from "../src/AgentWallet.sol";
import {RouterFixture} from "./DualPayRouter.t.sol";
import {MockUSD} from "./mocks/MockUSD.sol";

contract AgentWalletTest is RouterFixture {
    MockUSD internal usd;
    AgentWalletFactory internal factory;
    AgentWallet internal wallet;

    uint256 internal agentKey = 0xA6E47;
    address internal agent;
    address internal walletOwner = makeAddr("walletOwner");
    address internal otherMerchant = makeAddr("otherMerchant");

    uint128 internal constant CAP = 20_000_000; // 20 tUSD8 per payment
    uint128 internal constant DAILY = 50_000_000; // 50 tUSD8 per rolling day
    uint64 internal walletExpiry;
    uint256 internal nextId;

    function setUp() public {
        vm.warp(1_800_000_000);
        usd = new MockUSD();
        token = IERC20(address(usd));
        router = new DualPayRouter(token, vm.addr(signerKey), owner);
        factory = new AgentWalletFactory(router);
        agent = vm.addr(agentKey);
        walletExpiry = uint64(block.timestamp + 30 days);

        address[] memory merchants = new address[](1);
        merchants[0] = merchant;
        vm.prank(walletOwner);
        wallet = factory.createWallet(agent, CAP, DAILY, walletExpiry, merchants);
        usd.mint(address(wallet), 1_000_000_000);
    }

    function _newInvoice(address to, uint256 amount) internal returns (DualPayRouter.Invoice memory inv) {
        inv = DualPayRouter.Invoice({
            id: keccak256(abi.encode("agent-invoice", nextId++)),
            merchant: to,
            amount: amount,
            expiry: uint64(block.timestamp + 1 hours)
        });
    }

    function _agentPay(DualPayRouter.Invoice memory inv) internal {
        bytes memory voucher = _voucher(inv);
        vm.prank(agent);
        wallet.pay(inv, voucher);
    }

    function _intent(DualPayRouter.Invoice memory inv, uint256 key) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, wallet.payIntentDigest(inv));
        return abi.encodePacked(r, s, v);
    }

    // -------------------------------------------------------- happy path

    function test_factory_recordsWalletAndPolicy() public view {
        address[] memory wallets = factory.walletsOf(walletOwner);
        assertEq(wallets.length, 1);
        assertEq(wallets[0], address(wallet));
        assertEq(wallet.owner(), walletOwner);
        assertEq(wallet.agent(), agent);
        assertEq(wallet.perPaymentCap(), CAP);
        assertEq(wallet.dailyLimit(), DAILY);
        assertEq(wallet.expiresAt(), walletExpiry);
        assertTrue(wallet.isMerchantAllowed(merchant));
        assertTrue(wallet.isActive());
    }

    function test_agentPaysWithinLimits() public {
        DualPayRouter.Invoice memory inv = _newInvoice(merchant, 15_000_000);
        _agentPay(inv);
        assertEq(usd.balanceOf(merchant), 15_000_000);
        assertEq(router.payments(inv.id).payer, address(wallet));
        assertEq(wallet.spentLast24h(), 15_000_000);
        assertEq(wallet.remainingDaily(), DAILY - 15_000_000);
        assertEq(usd.allowance(address(wallet), address(router)), 0, "no allowance left behind");
    }

    function test_relayedPaymentWithAgentSignature() public {
        DualPayRouter.Invoice memory inv = _newInvoice(merchant, 5_000_000);
        bytes memory voucher = _voucher(inv);
        bytes memory sig = _intent(inv, agentKey);
        vm.prank(relayer);
        wallet.payWithSignature(inv, voucher, sig);
        assertEq(usd.balanceOf(merchant), 5_000_000);
        assertEq(wallet.spentLast24h(), 5_000_000);
    }

    // ------------------------------------------------- policy enforcement

    function test_revertsOverPerPaymentCap() public {
        DualPayRouter.Invoice memory inv = _newInvoice(merchant, CAP + 1);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverPerPaymentCap.selector, CAP + 1, CAP));
        vm.prank(agent);
        wallet.pay(inv, voucher);
        assertEq(usd.balanceOf(merchant), 0);
    }

    function test_revertsForMerchantNotOnAllowlist() public {
        DualPayRouter.Invoice memory inv = _newInvoice(otherMerchant, 1_000_000);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.MerchantNotAllowed.selector, otherMerchant));
        vm.prank(agent);
        wallet.pay(inv, voucher);
        assertEq(usd.balanceOf(otherMerchant), 0);
    }

    function test_revertsOverDailyLimit() public {
        _agentPay(_newInvoice(merchant, 20_000_000));
        _agentPay(_newInvoice(merchant, 20_000_000));
        DualPayRouter.Invoice memory inv = _newInvoice(merchant, 10_000_001);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverDailyLimit.selector, 10_000_001, 10_000_000));
        vm.prank(agent);
        wallet.pay(inv, voucher);
        _agentPay(_newInvoice(merchant, 10_000_000)); // exactly the remainder is fine
        assertEq(wallet.remainingDaily(), 0);
    }

    function test_dailyLimitRollsOff() public {
        _agentPay(_newInvoice(merchant, 20_000_000));
        vm.warp(block.timestamp + 12 hours);
        _agentPay(_newInvoice(merchant, 20_000_000));
        assertEq(wallet.spentLast24h(), 40_000_000);

        vm.warp(block.timestamp + 12 hours); // first payment is now 24h old
        assertEq(wallet.spentLast24h(), 20_000_000);
        _agentPay(_newInvoice(merchant, 20_000_000));

        vm.warp(block.timestamp + 2 days);
        assertEq(wallet.spentLast24h(), 0);
        assertEq(wallet.remainingDaily(), DAILY);
    }

    function test_relayedPaymentObeysTheSameLimits() public {
        DualPayRouter.Invoice memory inv = _newInvoice(otherMerchant, 1_000_000);
        bytes memory voucher = _voucher(inv);
        bytes memory sig = _intent(inv, agentKey);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.MerchantNotAllowed.selector, otherMerchant));
        wallet.payWithSignature(inv, voucher, sig);

        inv = _newInvoice(merchant, CAP + 1);
        voucher = _voucher(inv);
        sig = _intent(inv, agentKey);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverPerPaymentCap.selector, CAP + 1, CAP));
        wallet.payWithSignature(inv, voucher, sig);
    }

    function test_revertsAfterExpiry() public {
        vm.warp(uint256(walletExpiry) + 1);
        DualPayRouter.Invoice memory inv = _newInvoice(merchant, 1_000_000);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.WalletExpired.selector, walletExpiry));
        vm.prank(agent);
        wallet.pay(inv, voucher);
        assertFalse(wallet.isActive());
    }

    function test_revokeStopsAgentAndOnlyOwnerCanRevoke() public {
        vm.expectRevert(AgentWallet.NotOwner.selector);
        vm.prank(agent);
        wallet.revoke();

        vm.prank(walletOwner);
        wallet.revoke();
        assertFalse(wallet.isActive());

        DualPayRouter.Invoice memory inv = _newInvoice(merchant, 1_000_000);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert(AgentWallet.AgentRevoked.selector);
        vm.prank(agent);
        wallet.pay(inv, voucher);
        bytes memory sig = _intent(inv, agentKey);
        vm.expectRevert(AgentWallet.AgentRevoked.selector);
        wallet.payWithSignature(inv, voucher, sig);

        // A new agent key lifts the revoke; the old key stays locked out.
        uint256 newKey = 0xBEEF;
        vm.prank(walletOwner);
        wallet.setAgent(vm.addr(newKey));
        vm.expectRevert(AgentWallet.NotAgent.selector);
        vm.prank(agent);
        wallet.pay(inv, voucher);
        vm.prank(vm.addr(newKey));
        wallet.pay(inv, voucher);
        assertEq(usd.balanceOf(merchant), 1_000_000);
    }

    function test_onlyAgentCanPay() public {
        DualPayRouter.Invoice memory inv = _newInvoice(merchant, 1_000_000);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert(AgentWallet.NotAgent.selector);
        vm.prank(walletOwner);
        wallet.pay(inv, voucher);

        bytes memory forged = _intent(inv, 0xBAD);
        vm.expectRevert(AgentWallet.NotAgent.selector);
        wallet.payWithSignature(inv, voucher, forged);
        vm.expectRevert(AgentWallet.NotAgent.selector);
        wallet.payWithSignature(inv, voucher, hex"00");
    }

    function test_agentSignatureIsBoundToOneInvoice() public {
        DualPayRouter.Invoice memory signed = _newInvoice(merchant, 1_000_000);
        bytes memory sig = _intent(signed, agentKey);
        DualPayRouter.Invoice memory other = _newInvoice(merchant, 19_000_000);
        bytes memory otherVoucher = _voucher(other);
        vm.expectRevert(AgentWallet.NotAgent.selector);
        wallet.payWithSignature(other, otherVoucher, sig);
    }

    function test_forgedInvoiceIsRejectedByRouter() public {
        DualPayRouter.Invoice memory inv = _newInvoice(merchant, 1_000_000);
        bytes memory forged = _voucherWith(inv, 0xBAD);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        vm.prank(agent);
        wallet.pay(inv, forged);
        assertEq(wallet.spentLast24h(), 0, "failed payment must not count as spend");
    }

    // ------------------------------------------------------ owner controls

    function test_ownerControlsAreOwnerOnly() public {
        vm.startPrank(agent);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        wallet.setLimits(type(uint128).max, type(uint128).max, type(uint64).max);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        wallet.setMerchantAllowed(otherMerchant, true);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        wallet.setAgent(agent);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        wallet.withdraw(agent, 1);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        wallet.transferOwnership(agent);
        vm.stopPrank();
    }

    function test_ownerUpdatesPolicyAndWithdraws() public {
        vm.startPrank(walletOwner);
        wallet.setLimits(5_000_000, 6_000_000, walletExpiry);
        wallet.setMerchantAllowed(otherMerchant, true);
        wallet.setMerchantAllowed(merchant, false);
        vm.stopPrank();

        DualPayRouter.Invoice memory blocked = _newInvoice(merchant, 1_000_000);
        bytes memory voucher = _voucher(blocked);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.MerchantNotAllowed.selector, merchant));
        vm.prank(agent);
        wallet.pay(blocked, voucher);

        _agentPay(_newInvoice(otherMerchant, 5_000_000));
        assertEq(usd.balanceOf(otherMerchant), 5_000_000);

        vm.prank(walletOwner);
        wallet.withdraw(walletOwner, 100_000_000);
        assertEq(usd.balanceOf(walletOwner), 100_000_000);
        assertEq(wallet.balance(), 1_000_000_000 - 5_000_000 - 100_000_000);
    }

    function test_allowlistIsEnumerableAndDeduplicated() public {
        address third = makeAddr("third");
        vm.startPrank(walletOwner);
        wallet.setMerchantAllowed(merchant, true); // already allowed: no duplicate
        wallet.setMerchantAllowed(otherMerchant, true);
        wallet.setMerchantAllowed(third, true);
        assertEq(wallet.allowedMerchants().length, 3);

        wallet.setMerchantAllowed(merchant, false);
        wallet.setMerchantAllowed(merchant, false); // already removed: no-op
        vm.stopPrank();

        address[] memory list = wallet.allowedMerchants();
        assertEq(list.length, 2);
        assertTrue(list[0] != merchant && list[1] != merchant);
        assertFalse(wallet.isMerchantAllowed(merchant));
        assertTrue(wallet.isMerchantAllowed(otherMerchant));
        assertTrue(wallet.isMerchantAllowed(third));
    }

    // --------------------------------------------------------------- fuzz

    function testFuzz_capAndAllowlist(uint256 amount, bool allowed) public {
        amount = bound(amount, 1, 1_000_000_000);
        address to = allowed ? merchant : otherMerchant;
        DualPayRouter.Invoice memory inv = _newInvoice(to, amount);
        bytes memory voucher = _voucher(inv);
        vm.prank(agent);
        if (!allowed) {
            vm.expectRevert(abi.encodeWithSelector(AgentWallet.MerchantNotAllowed.selector, to));
            wallet.pay(inv, voucher);
        } else if (amount > CAP) {
            vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverPerPaymentCap.selector, amount, CAP));
            wallet.pay(inv, voucher);
        } else {
            wallet.pay(inv, voucher);
            assertEq(usd.balanceOf(merchant), amount);
        }
    }

    /// Whatever the sequence of payments and time jumps, spend inside any 24h window stays within the limit.
    function testFuzz_dailyLimitHolds(uint256[12] memory amounts, uint256[12] memory gaps) public {
        for (uint256 i = 0; i < amounts.length; i++) {
            vm.warp(block.timestamp + bound(gaps[i], 0, 9 hours));
            uint256 amount = bound(amounts[i], 1, CAP);
            DualPayRouter.Invoice memory inv = _newInvoice(merchant, amount);
            bytes memory voucher = _voucher(inv);
            uint256 remaining = wallet.remainingDaily();
            vm.prank(agent);
            if (amount > remaining) {
                vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverDailyLimit.selector, amount, remaining));
            }
            wallet.pay(inv, voucher);
            assertLe(wallet.spentLast24h(), DAILY);
        }
    }
}
