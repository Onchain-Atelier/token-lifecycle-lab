// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {TransferPolicy} from "./TransferPolicy.sol";

/// @notice ERC-20 research token with role-controlled issuance and transfer policies.
/// @dev Intended for a local development network, not for custody of real assets.
contract LifecycleToken is ERC20, TransferPolicy {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    error InvalidAmount();

    constructor(address admin, address issuer, address policyManager)
        ERC20("OnChain Atelier Demo Token", "OADT")
        TransferPolicy(admin, policyManager)
    {
        if (issuer == address(0) || issuer == admin || issuer == policyManager) {
            revert InvalidRoleAccount();
        }
        _grantRole(ISSUER_ROLE, issuer);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external onlyRole(ISSUER_ROLE) {
        if (amount == 0) revert InvalidAmount();
        _mint(to, amount);
    }

    function burn(uint256 amount) external {
        if (amount == 0) revert InvalidAmount();
        _burn(_msgSender(), amount);
    }

    /// @dev OpenZeppelin ERC-20 routes mint, transfer, transferFrom and burn through _update.
    function _update(address from, address to, uint256 amount) internal override {
        _checkPolicy(from, to);
        super._update(from, to, amount);
    }
}
