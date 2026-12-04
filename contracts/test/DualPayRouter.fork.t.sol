// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {DualPayRouter} from "../src/DualPayRouter.sol";
import {RouterFixture} from "./DualPayRouter.t.sol";

interface IDomainSeparator {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

/// @notice Runs both pay paths and a refund against the real tUSD8 on an Aevum fork.
///         Run with: forge test --match-contract Fork --fork-url aevum
///         Skipped when no fork is active.
contract DualPayRouterForkTest is RouterFixture {
    address internal constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    uint256 internal constant AMOUNT = 12_340_000; // 12.34 tUSD8

    bool internal onAevum;

    function setUp() public {
        onAevum = block.chainid == 44005;
        if (!onAevum) return;
        token = IERC20(TUSD8);
        tokenDomainSeparator = IDomainSeparator(TUSD8).DOMAIN_SEPARATOR();
        router = new DualPayRouter(token, vm.addr(signerKey), owner);
        payer = vm.addr(payerKey);
        deal(TUSD8, payer, 100_000_000);
    }

    function testFork_payAndRefund() public {
        if (!onAevum) return;
        DualPayRouter.Invoice memory inv = _invoice(keccak256("fork_1"), AMOUNT, uint64(block.timestamp + 600));
        uint256 merchantBefore = token.balanceOf(merchant);

        vm.startPrank(payer);
        token.approve(address(router), AMOUNT);
        router.pay(inv, _voucher(inv));
        vm.stopPrank();
        assertEq(token.balanceOf(merchant), merchantBefore + AMOUNT);
        assertEq(token.balanceOf(address(router)), 0);

        vm.startPrank(merchant);
        token.approve(address(router), AMOUNT);
        router.refund(inv.id);
        vm.stopPrank();
        assertEq(token.balanceOf(payer), 100_000_000);
        assertEq(token.balanceOf(merchant), merchantBefore);
    }

    function testFork_payWithAuthorization() public {
        if (!onAevum) return;
        DualPayRouter.Invoice memory inv = _invoice(keccak256("fork_2"), AMOUNT, uint64(block.timestamp + 600));
        uint256 merchantBefore = token.balanceOf(merchant);
        (uint8 v, bytes32 r, bytes32 s) = _authorize(inv, payerKey, 0, inv.expiry);

        vm.prank(relayer);
        router.payWithAuthorization(inv, _voucher(inv), payer, 0, inv.expiry, v, r, s);

        assertEq(token.balanceOf(merchant), merchantBefore + AMOUNT);
        assertEq(token.balanceOf(payer), 100_000_000 - AMOUNT);
        assertEq(token.balanceOf(address(router)), 0);
        assertEq(router.payments(inv.id).payer, payer);
    }
}
