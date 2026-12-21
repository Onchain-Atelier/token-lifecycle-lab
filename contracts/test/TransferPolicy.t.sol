// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {TransferPolicy} from "../src/TransferPolicy.sol";
import {TokenTestBase} from "./TokenTestBase.sol";

contract TransferPolicyTest is TokenTestBase {
    event AllowlistUpdated(address indexed account, bool allowed, address indexed operator);

    function testCannotMintOrTransferToDisallowedRecipient() public {
        bytes memory reason =
            abi.encodeWithSelector(TransferPolicy.AccountNotAllowed.selector, carol);
        vm.expectRevert(reason);
        vm.prank(issuer);
        token.mint(carol, UNIT);
        vm.expectRevert(reason);
        vm.prank(alice);
        token.transfer(carol, UNIT);
        assertEq(token.totalSupply(), 1250 * UNIT);
        assertEq(token.balanceOf(carol), 0);
    }

    function testPolicyUpdateMakesPreviouslyRejectedTransferPossible() public {
        vm.expectEmit(true, true, false, true, address(token));
        emit AllowlistUpdated(carol, true, policyManager);
        vm.prank(policyManager);
        token.setAllowed(carol, true);
        vm.prank(alice);
        token.transfer(carol, 10 * UNIT);
        assertTrue(token.isAllowed(carol));
        assertEq(token.balanceOf(carol), 10 * UNIT);
    }

    function testRemovingSenderPreservesBalanceButBlocksTransferAndAllowsSelfBurn() public {
        vm.prank(policyManager);
        token.setAllowed(alice, false);
        assertEq(token.balanceOf(alice), 1000 * UNIT);
        vm.expectRevert(abi.encodeWithSelector(TransferPolicy.AccountNotAllowed.selector, alice));
        vm.prank(alice);
        token.transfer(bob, UNIT);
        vm.prank(alice);
        token.burn(UNIT);
        assertEq(token.balanceOf(alice), 999 * UNIT);
        assertEq(token.totalSupply(), 1249 * UNIT);
    }

    function testTransferFromChecksOwnerRecipientAndAllowance() public {
        vm.prank(alice);
        token.approve(spender, 10 * UNIT);
        vm.expectRevert(abi.encodeWithSelector(TransferPolicy.AccountNotAllowed.selector, carol));
        vm.prank(spender);
        token.transferFrom(alice, carol, UNIT);
        assertEq(token.allowance(alice, spender), 10 * UNIT);
        vm.prank(spender);
        token.transferFrom(alice, bob, 2 * UNIT);
        assertEq(token.allowance(alice, spender), 8 * UNIT);
        vm.prank(policyManager);
        token.setAllowed(alice, false);
        vm.expectRevert(abi.encodeWithSelector(TransferPolicy.AccountNotAllowed.selector, alice));
        vm.prank(spender);
        token.transferFrom(alice, bob, UNIT);
        assertEq(token.allowance(alice, spender), 8 * UNIT);
        assertEq(token.balanceOf(alice), 998 * UNIT);
    }

    function testTransferFromRequiresAllowance() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientAllowance.selector, spender, 0, UNIT
            )
        );
        vm.prank(spender);
        token.transferFrom(alice, bob, UNIT);
    }

    function testPauseBlocksEveryBalanceChangingPathButNotApprovalOrPolicyChanges() public {
        vm.prank(policyManager);
        token.pause();
        vm.prank(alice);
        token.approve(spender, UNIT);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vm.prank(issuer);
        token.mint(alice, UNIT);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vm.prank(alice);
        token.transfer(bob, UNIT);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vm.prank(spender);
        token.transferFrom(alice, bob, UNIT);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vm.prank(alice);
        token.burn(UNIT);
        assertEq(token.allowance(alice, spender), UNIT);
        assertEq(token.totalSupply(), 1250 * UNIT);
        vm.startPrank(policyManager);
        token.setAllowed(carol, true);
        token.unpause();
        vm.stopPrank();
        vm.prank(spender);
        token.transferFrom(alice, carol, UNIT);
        assertEq(token.balanceOf(carol), UNIT);
    }

    function testOnlyPolicyRoleCanManagePolicy() public {
        bytes32 role = token.POLICY_ROLE();
        bytes memory reason = abi.encodeWithSelector(
            IAccessControl.AccessControlUnauthorizedAccount.selector, admin, role
        );
        vm.expectRevert(reason);
        vm.prank(admin);
        token.setAllowed(carol, true);
        vm.expectRevert(reason);
        vm.prank(admin);
        token.pause();
        vm.expectRevert(reason);
        vm.prank(admin);
        token.unpause();
        assertFalse(token.isAllowed(carol));
        assertFalse(token.paused());
    }

    function testInvalidAndUnchangedPolicy() public {
        vm.expectRevert(TransferPolicy.InvalidPolicyAccount.selector);
        vm.prank(policyManager);
        token.setAllowed(address(0), true);
        vm.expectRevert(
            abi.encodeWithSelector(TransferPolicy.UnchangedPolicy.selector, alice, true)
        );
        vm.prank(policyManager);
        token.setAllowed(alice, true);
    }
}
