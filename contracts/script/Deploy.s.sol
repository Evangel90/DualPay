// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {DualPayRouter} from "../src/DualPayRouter.sol";
import {AgentWalletFactory} from "../src/AgentWallet.sol";

/// @notice Deploys DualPayRouter and AgentWalletFactory to Aevum testnet.
///   forge script script/Deploy.s.sol --rpc-url aevum --broadcast --legacy
/// Env: DEPLOYER_PRIVATE_KEY, VOUCHER_SIGNER_ADDRESS; optional TOKEN_ADDRESS, ROUTER_OWNER.
contract Deploy is Script {
    address internal constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external returns (DualPayRouter router, AgentWalletFactory factory) {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address signer = vm.envAddress("VOUCHER_SIGNER_ADDRESS");
        address tokenAddr = vm.envOr("TOKEN_ADDRESS", TUSD8);
        address owner = vm.envOr("ROUTER_OWNER", vm.addr(deployerKey));

        vm.startBroadcast(deployerKey);
        router = new DualPayRouter(IERC20(tokenAddr), signer, owner);
        factory = new AgentWalletFactory(router);
        vm.stopBroadcast();

        console2.log("DualPayRouter:", address(router));
        console2.log("AgentWalletFactory:", address(factory));
        console2.log("token:", tokenAddr);
        console2.log("voucherSigner:", signer);
        console2.log("owner:", owner);
    }
}
