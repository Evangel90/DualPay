// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice The part of EIP-3009 the router uses. tUSD8 implements it.
interface IERC3009 {
    /// @dev Like transferWithAuthorization, but only the payee (`to`) may submit it,
    ///      so nobody can front-run the router and detach the transfer from the invoice.
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}
