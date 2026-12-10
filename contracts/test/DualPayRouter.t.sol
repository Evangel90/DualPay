// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {DualPayRouter} from "../src/DualPayRouter.sol";
import {MockUSD} from "./mocks/MockUSD.sol";

/// @dev Shared helpers: voucher signing and EIP-3009 signing against any token.
abstract contract RouterFixture is Test {
    bytes32 internal constant RECEIVE_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );

    DualPayRouter internal router;
    IERC20 internal token;
    bytes32 internal tokenDomainSeparator;

    uint256 internal signerKey = 0xA11CE;
    uint256 internal payerKey = 0xB0B;
    address internal owner = makeAddr("owner");
    address internal merchant = makeAddr("merchant");
    address internal payer;
    address internal relayer = makeAddr("relayer");

    function _invoice(bytes32 id, uint256 amount, uint64 expiry) internal view returns (DualPayRouter.Invoice memory) {
        return DualPayRouter.Invoice({id: id, merchant: merchant, amount: amount, expiry: expiry});
    }

    function _voucher(DualPayRouter.Invoice memory inv) internal view returns (bytes memory) {
        return _voucherWith(inv, signerKey);
    }

    function _voucherWith(DualPayRouter.Invoice memory inv, uint256 key) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, router.invoiceDigest(inv));
        return abi.encodePacked(r, s, v);
    }

    function _authorize(DualPayRouter.Invoice memory inv, uint256 key, uint256 validAfter, uint256 validBefore)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                RECEIVE_TYPEHASH,
                vm.addr(key),
                address(router),
                inv.amount,
                validAfter,
                validBefore,
                router.invoiceDigest(inv)
            )
        );
        return vm.sign(key, keccak256(abi.encodePacked("\x19\x01", tokenDomainSeparator, structHash)));
    }
}

contract DualPayRouterTest is RouterFixture {
    event InvoicePaid(bytes32 indexed invoiceId, address indexed merchant, address indexed payer, uint256 amount);
    event InvoiceRefunded(bytes32 indexed invoiceId, address indexed merchant, address indexed payer, uint256 amount);

    MockUSD internal usd;
    bytes32 internal constant ID = keccak256("inv_1");
    uint256 internal constant AMOUNT = 25_000_000; // 25 tUSD8
    uint64 internal expiry;

    function setUp() public {
        vm.warp(1_800_000_000);
        usd = new MockUSD();
        token = IERC20(address(usd));
        tokenDomainSeparator = usd.DOMAIN_SEPARATOR();
        router = new DualPayRouter(token, vm.addr(signerKey), owner);
        payer = vm.addr(payerKey);
        usd.mint(payer, 1_000_000_000);
        expiry = uint64(block.timestamp + 15 minutes);
    }

    // ------------------------------------------------------------- pay

    function test_pay_movesExactAmountToMerchant() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        vm.expectEmit(address(router));
        emit InvoicePaid(ID, merchant, payer, AMOUNT);
        router.pay(inv, _voucher(inv));
        vm.stopPrank();

        assertEq(usd.balanceOf(merchant), AMOUNT);
        assertEq(usd.balanceOf(payer), 1_000_000_000 - AMOUNT);
        assertEq(usd.balanceOf(address(router)), 0, "router must not hold funds");
        assertTrue(router.isPaid(ID));
        DualPayRouter.Payment memory p = router.payments(ID);
        assertEq(p.payer, payer);
        assertEq(p.merchant, merchant);
        assertEq(p.amount, AMOUNT);
        assertEq(p.refunded, 0);
    }

    function test_pay_revertsWhenExpired() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        vm.prank(payer);
        usd.approve(address(router), AMOUNT);
        vm.warp(uint256(expiry) + 1);
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceExpired.selector, expiry));
        vm.prank(payer);
        router.pay(inv, voucher);
    }

    function test_pay_succeedsAtExactExpiry() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        vm.warp(expiry);
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        router.pay(inv, voucher);
        vm.stopPrank();
        assertTrue(router.isPaid(ID));
    }

    function test_pay_revertsWhenAlreadyPaid() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT * 2);
        router.pay(inv, voucher);
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceAlreadyPaid.selector, ID));
        router.pay(inv, voucher);
        vm.stopPrank();
        assertEq(usd.balanceOf(merchant), AMOUNT);
    }

    function test_pay_revertsWhenAmountAltered() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        inv.amount = AMOUNT - 1; // underpay using the voucher of the real invoice
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.pay(inv, voucher);
        vm.stopPrank();
    }

    function test_pay_revertsWhenMerchantAltered() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        inv.merchant = makeAddr("thief");
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.pay(inv, voucher);
        vm.stopPrank();
    }

    function test_pay_revertsWhenExpiryExtended() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        inv.expiry = expiry + 1 days;
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.pay(inv, voucher);
        vm.stopPrank();
    }

    function test_pay_revertsWhenVoucherForged() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory forged = _voucherWith(inv, 0xBAD);
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.pay(inv, forged);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.pay(inv, hex"1234");
        vm.stopPrank();
    }

    function test_pay_revertsOnZeroAmount() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, 0, expiry);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert(DualPayRouter.ZeroAmount.selector);
        vm.prank(payer);
        router.pay(inv, voucher);
    }

    function test_pay_revertsWithoutAllowance() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        vm.expectRevert();
        vm.prank(payer);
        router.pay(inv, voucher);
        assertFalse(router.isPaid(ID));
    }

    function test_voucherFromAnotherRouterIsRejected() public {
        DualPayRouter other = new DualPayRouter(token, vm.addr(signerKey), owner);
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv); // signed for `router`
        vm.startPrank(payer);
        usd.approve(address(other), AMOUNT);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        other.pay(inv, voucher);
        vm.stopPrank();
    }

    // ---------------------------------------------- payWithAuthorization

    function test_payWithAuthorization_relayedWithOneSignature() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, payerKey, 0, expiry);

        vm.expectEmit(address(router));
        emit InvoicePaid(ID, merchant, payer, AMOUNT);
        vm.prank(relayer);
        router.payWithAuthorization(inv, _voucher(inv), payer, 0, expiry, v, r, s);

        assertEq(usd.balanceOf(merchant), AMOUNT);
        assertEq(usd.balanceOf(address(router)), 0, "router must not hold funds");
        assertEq(usd.balanceOf(relayer), 0);
        assertEq(router.payments(ID).payer, payer);
    }

    function test_payWithAuthorization_cannotBeSpentOnAnotherInvoice() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, payerKey, 0, expiry);

        // Same amount, different invoice: the nonce no longer matches the signature.
        DualPayRouter.Invoice memory other = _invoice(keccak256("inv_2"), AMOUNT, expiry);
        bytes memory otherVoucher = _voucher(other);
        vm.expectRevert("invalid signature");
        vm.prank(relayer);
        router.payWithAuthorization(other, otherVoucher, payer, 0, expiry, v, r, s);
    }

    function test_payWithAuthorization_revertsWhenReplayed() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, payerKey, 0, expiry);
        router.payWithAuthorization(inv, voucher, payer, 0, expiry, v, r, s);
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceAlreadyPaid.selector, ID));
        router.payWithAuthorization(inv, voucher, payer, 0, expiry, v, r, s);
    }

    function test_payWithAuthorization_revertsWhenSignedByWrongKey() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, 0xBAD, 0, expiry);
        vm.expectRevert("invalid signature");
        router.payWithAuthorization(inv, voucher, payer, 0, expiry, v, r, s);
    }

    function test_payWithAuthorization_revertsWhenInvoiceExpired() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, payerKey, 0, type(uint256).max);
        vm.warp(uint256(expiry) + 1);
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceExpired.selector, expiry));
        router.payWithAuthorization(inv, voucher, payer, 0, type(uint256).max, v, r, s);
    }

    function test_payWithAuthorization_revertsWhenVoucherForged() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory forged = _voucherWith(inv, 0xBAD);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, payerKey, 0, expiry);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.payWithAuthorization(inv, forged, payer, 0, expiry, v, r, s);
    }

    // ----------------------------------------------------------- refund

    function _payInvoice() internal returns (DualPayRouter.Invoice memory inv) {
        inv = _invoice(ID, AMOUNT, expiry);
        bytes memory voucher = _voucher(inv);
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        router.pay(inv, voucher);
        vm.stopPrank();
    }

    function test_refund_fullGoesBackToPayer() public {
        _payInvoice();
        vm.startPrank(merchant);
        usd.approve(address(router), AMOUNT);
        vm.expectEmit(address(router));
        emit InvoiceRefunded(ID, merchant, payer, AMOUNT);
        router.refund(ID);
        vm.stopPrank();

        assertEq(usd.balanceOf(payer), 1_000_000_000);
        assertEq(usd.balanceOf(merchant), 0);
        assertEq(router.payments(ID).refunded, AMOUNT);
    }

    function test_refund_partialsAddUpToAmountAndNoMore() public {
        _payInvoice();
        vm.startPrank(merchant);
        usd.approve(address(router), type(uint256).max);
        router.refund(ID, 10_000_000);
        router.refund(ID, 15_000_000);
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.RefundExceedsPayment.selector, 1, 0));
        router.refund(ID, 1);
        vm.expectRevert(DualPayRouter.ZeroAmount.selector);
        router.refund(ID); // nothing left
        vm.stopPrank();
        assertEq(usd.balanceOf(payer), 1_000_000_000);
    }

    function test_refund_revertsForStranger() public {
        _payInvoice();
        vm.prank(merchant);
        usd.approve(address(router), AMOUNT);
        vm.expectRevert(DualPayRouter.NotMerchantOrOperator.selector);
        vm.prank(makeAddr("stranger"));
        router.refund(ID);
        vm.expectRevert(DualPayRouter.NotMerchantOrOperator.selector);
        vm.prank(payer);
        router.refund(ID);
    }

    function test_refund_revertsWhenNotPaid() public {
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceNotPaid.selector, ID));
        vm.prank(merchant);
        router.refund(ID);
    }

    function test_refund_byOperatorUsesMerchantFunds() public {
        _payInvoice();
        address operator = makeAddr("operator");
        vm.startPrank(merchant);
        usd.approve(address(router), AMOUNT);
        router.setRefundOperator(operator, true);
        vm.stopPrank();

        vm.prank(operator);
        router.refund(ID, 5_000_000);
        assertEq(usd.balanceOf(payer), 1_000_000_000 - AMOUNT + 5_000_000);
        assertEq(usd.balanceOf(operator), 0);

        vm.prank(merchant);
        router.setRefundOperator(operator, false);
        vm.expectRevert(DualPayRouter.NotMerchantOrOperator.selector);
        vm.prank(operator);
        router.refund(ID, 1);
    }

    // ------------------------------------------- refund operator by signature

    uint256 internal constant MERCHANT_KEY = 0xC0FFEE;

    function _operatorSig(uint256 key, address m, address operator, bool allowed, uint256 nonce, uint256 deadline)
        internal
        view
        returns (bytes memory)
    {
        bytes32 structHash =
            keccak256(abi.encode(router.REFUND_OPERATOR_TYPEHASH(), m, operator, allowed, nonce, deadline));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", router.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_setRefundOperatorWithSig_relayedByAnyone() public {
        address m = vm.addr(MERCHANT_KEY);
        address operator = makeAddr("operator");
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _operatorSig(MERCHANT_KEY, m, operator, true, 0, deadline);

        vm.prank(relayer);
        router.setRefundOperatorWithSig(m, operator, true, deadline, sig);
        assertTrue(router.isRefundOperator(m, operator));
        assertEq(router.nonces(m), 1);

        // Revoking works the same way with the next nonce.
        sig = _operatorSig(MERCHANT_KEY, m, operator, false, 1, deadline);
        vm.prank(relayer);
        router.setRefundOperatorWithSig(m, operator, false, deadline, sig);
        assertFalse(router.isRefundOperator(m, operator));
    }

    function test_setRefundOperatorWithSig_cannotBeReplayed() public {
        address m = vm.addr(MERCHANT_KEY);
        address operator = makeAddr("operator");
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory grant = _operatorSig(MERCHANT_KEY, m, operator, true, 0, deadline);
        router.setRefundOperatorWithSig(m, operator, true, deadline, grant);
        bytes memory revoke = _operatorSig(MERCHANT_KEY, m, operator, false, 1, deadline);
        router.setRefundOperatorWithSig(m, operator, false, deadline, revoke);

        vm.expectRevert(DualPayRouter.InvalidSignature.selector);
        router.setRefundOperatorWithSig(m, operator, true, deadline, grant);
        assertFalse(router.isRefundOperator(m, operator));
    }

    function test_setRefundOperatorWithSig_rejectsExpired() public {
        address m = vm.addr(MERCHANT_KEY);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _operatorSig(MERCHANT_KEY, m, relayer, true, 0, deadline);
        vm.warp(deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.SignatureExpired.selector, deadline));
        router.setRefundOperatorWithSig(m, relayer, true, deadline, sig);
    }

    function test_setRefundOperatorWithSig_rejectsWrongSignerOrAlteredFields() public {
        address m = vm.addr(MERCHANT_KEY);
        uint256 deadline = block.timestamp + 1 hours;
        // Signed by someone else for this merchant.
        bytes memory forged = _operatorSig(0xBAD, m, relayer, true, 0, deadline);
        vm.expectRevert(DualPayRouter.InvalidSignature.selector);
        router.setRefundOperatorWithSig(m, relayer, true, deadline, forged);

        bytes memory sig = _operatorSig(MERCHANT_KEY, m, relayer, true, 0, deadline);
        vm.expectRevert(DualPayRouter.InvalidSignature.selector);
        router.setRefundOperatorWithSig(m, makeAddr("other"), true, deadline, sig); // operator swapped
        vm.expectRevert(DualPayRouter.InvalidSignature.selector);
        router.setRefundOperatorWithSig(m, relayer, true, deadline + 1, sig); // deadline altered
        vm.expectRevert(DualPayRouter.InvalidSignature.selector);
        router.setRefundOperatorWithSig(merchant, relayer, true, deadline, sig); // other merchant
        assertFalse(router.isRefundOperator(m, relayer));
    }

    function test_setRefundOperator_rejectsZeroOperator() public {
        vm.expectRevert(DualPayRouter.ZeroAddress.selector);
        vm.prank(merchant);
        router.setRefundOperator(address(0), true);
    }

    function test_refund_byOperatorAuthorisedBySignature() public {
        // Same flow as above, but the merchant is a key-holder that never sends a transaction.
        address m = vm.addr(MERCHANT_KEY);
        DualPayRouter.Invoice memory inv = DualPayRouter.Invoice({id: ID, merchant: m, amount: AMOUNT, expiry: expiry});
        bytes memory voucher = _voucher(inv);
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        router.pay(inv, voucher);
        vm.stopPrank();

        uint256 deadline = block.timestamp + 1 hours;
        router.setRefundOperatorWithSig(
            m, relayer, true, deadline, _operatorSig(MERCHANT_KEY, m, relayer, true, 0, deadline)
        );
        vm.prank(m);
        usd.approve(address(router), AMOUNT); // stands in for EIP-2612 permit, covered by the fork test

        vm.prank(relayer);
        router.refund(ID, 7_000_000);
        assertEq(usd.balanceOf(payer), 1_000_000_000 - AMOUNT + 7_000_000);
        assertEq(usd.balanceOf(m), AMOUNT - 7_000_000);
    }

    function test_refundedInvoiceCannotBePaidAgain() public {
        DualPayRouter.Invoice memory inv = _payInvoice();
        bytes memory voucher = _voucher(inv);
        vm.startPrank(merchant);
        usd.approve(address(router), AMOUNT);
        router.refund(ID);
        vm.stopPrank();
        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceAlreadyPaid.selector, ID));
        router.pay(inv, voucher);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ admin

    function test_setVoucherSigner_onlyOwnerAndInvalidatesOldVouchers() public {
        DualPayRouter.Invoice memory inv = _invoice(ID, AMOUNT, expiry);
        bytes memory oldVoucher = _voucher(inv);

        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(this)));
        router.setVoucherSigner(address(1));

        vm.startPrank(owner);
        vm.expectRevert(DualPayRouter.ZeroAddress.selector);
        router.setVoucherSigner(address(0));
        router.setVoucherSigner(vm.addr(0xC0FFEE));
        vm.stopPrank();

        vm.startPrank(payer);
        usd.approve(address(router), AMOUNT);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.pay(inv, oldVoucher);
        router.pay(inv, _voucherWith(inv, 0xC0FFEE));
        vm.stopPrank();
    }

    function test_constructor_rejectsZeroAddresses() public {
        vm.expectRevert(DualPayRouter.ZeroAddress.selector);
        new DualPayRouter(IERC20(address(0)), vm.addr(signerKey), owner);
        vm.expectRevert(DualPayRouter.ZeroAddress.selector);
        new DualPayRouter(token, address(0), owner);
    }

    // ------------------------------------------------------------- fuzz

    function testFuzz_pay(bytes32 id, uint256 amount, uint64 expiry_, uint64 now_) public {
        amount = bound(amount, 1, type(uint128).max);
        now_ = uint64(bound(now_, 1, type(uint64).max - 1));
        vm.warp(now_);
        usd.mint(payer, amount);
        uint256 payerBefore = usd.balanceOf(payer);

        DualPayRouter.Invoice memory inv = _invoice(id, amount, expiry_);
        bytes memory voucher = _voucher(inv);
        vm.startPrank(payer);
        usd.approve(address(router), amount);
        if (now_ > expiry_) {
            vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceExpired.selector, expiry_));
            router.pay(inv, voucher);
            assertEq(usd.balanceOf(merchant), 0);
        } else {
            router.pay(inv, voucher);
            assertEq(usd.balanceOf(merchant), amount);
            assertEq(usd.balanceOf(payer), payerBefore - amount);
        }
        vm.stopPrank();
        assertEq(usd.balanceOf(address(router)), 0);
    }

    function testFuzz_pay_wrongAmountAlwaysReverts(uint256 signedAmount, uint256 paidAmount) public {
        signedAmount = bound(signedAmount, 1, type(uint128).max);
        paidAmount = bound(paidAmount, 1, type(uint128).max);
        vm.assume(signedAmount != paidAmount);
        usd.mint(payer, paidAmount);

        DualPayRouter.Invoice memory inv = _invoice(ID, signedAmount, expiry);
        bytes memory voucher = _voucher(inv);
        inv.amount = paidAmount;
        vm.startPrank(payer);
        usd.approve(address(router), paidAmount);
        vm.expectRevert(DualPayRouter.InvalidVoucher.selector);
        router.pay(inv, voucher);
        vm.stopPrank();
    }

    function testFuzz_payWithAuthorization(bytes32 id, uint256 amount, uint64 expiry_, uint64 now_) public {
        amount = bound(amount, 1, type(uint128).max);
        now_ = uint64(bound(now_, 1, type(uint64).max - 1));
        vm.warp(now_);
        usd.mint(payer, amount);

        DualPayRouter.Invoice memory inv = _invoice(id, amount, expiry_);
        bytes memory voucher = _voucher(inv);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, payerKey, 0, type(uint256).max);
        vm.prank(relayer);
        if (now_ > expiry_) {
            vm.expectRevert(abi.encodeWithSelector(DualPayRouter.InvoiceExpired.selector, expiry_));
            router.payWithAuthorization(inv, voucher, payer, 0, type(uint256).max, v, r, s);
        } else {
            router.payWithAuthorization(inv, voucher, payer, 0, type(uint256).max, v, r, s);
            assertEq(usd.balanceOf(merchant), amount);
        }
        assertEq(usd.balanceOf(address(router)), 0);
    }

    function testFuzz_refund_neverExceedsPayment(uint256 amount, uint256 first, uint256 second) public {
        amount = bound(amount, 1, 1_000_000_000);
        first = bound(first, 1, amount);
        second = bound(second, 1, type(uint128).max);

        DualPayRouter.Invoice memory inv = _invoice(ID, amount, expiry);
        bytes memory voucher = _voucher(inv);
        vm.startPrank(payer);
        usd.approve(address(router), amount);
        router.pay(inv, voucher);
        vm.stopPrank();

        usd.mint(merchant, type(uint128).max); // merchant is rich: only the router limits refunds
        vm.startPrank(merchant);
        usd.approve(address(router), type(uint256).max);
        router.refund(ID, first);
        if (second > amount - first) {
            vm.expectRevert(abi.encodeWithSelector(DualPayRouter.RefundExceedsPayment.selector, second, amount - first));
            router.refund(ID, second);
        } else {
            router.refund(ID, second);
        }
        vm.stopPrank();
        assertLe(router.payments(ID).refunded, amount);
        assertLe(usd.balanceOf(payer), 1_000_000_000);
    }
}
