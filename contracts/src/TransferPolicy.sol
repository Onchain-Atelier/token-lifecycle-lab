// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/// @notice Shared on-chain transfer rules for the research token.
abstract contract TransferPolicy is AccessControl, Pausable {
    bytes32 public constant POLICY_ROLE = keccak256("POLICY_ROLE");

    error InvalidRoleAccount();
    error InvalidPolicyAccount();
    error UnchangedPolicy(address account, bool allowed);
    error AccountNotAllowed(address account);

    event AllowlistUpdated(address indexed account, bool allowed, address indexed operator);

    mapping(address => bool) private _allowed;

    constructor(address admin, address policyManager) {
        if (admin == address(0) || policyManager == address(0) || admin == policyManager) {
            revert InvalidRoleAccount();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(POLICY_ROLE, policyManager);
    }

    function isAllowed(address account) public view returns (bool) {
        return _allowed[account];
    }

    function setAllowed(address account, bool allowed) external onlyRole(POLICY_ROLE) {
        if (account == address(0)) revert InvalidPolicyAccount();
        if (_allowed[account] == allowed) revert UnchangedPolicy(account, allowed);
        _allowed[account] = allowed;
        emit AllowlistUpdated(account, allowed, _msgSender());
    }

    function pause() external onlyRole(POLICY_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(POLICY_ROLE) {
        _unpause();
    }

    /// @dev All balance-changing paths pass here. A holder may self-burn after
    /// allowlist removal, but never while the token is paused.
    function _checkPolicy(address from, address to) internal view {
        _requireNotPaused();
        if (from != address(0) && to != address(0) && !_allowed[from]) {
            revert AccountNotAllowed(from);
        }
        if (to != address(0) && !_allowed[to]) revert AccountNotAllowed(to);
    }
}
