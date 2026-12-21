// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {LifecycleToken} from "../src/LifecycleToken.sol";
import {TransferPolicy} from "../src/TransferPolicy.sol";
import {TokenTestBase} from "./TokenTestBase.sol";

contract LifecycleTokenTest is TokenTestBase {
    event Transfer(address indexed from, address indexed to, uint256 value);

    function testDocumentedLifecycleScenario() public {
        vm.prank(issuer);
        token.mint(alice, 100_125_000);
        vm.prank(alice);
        token.transfer(bob, 150_000_001);
        vm.expectRevert(abi.encodeWithSelector(TransferPolicy.AccountNotAllowed.selector, carol));
        vm.prank(alice);
        token.transfer(carol, 10 * UNIT);
        vm.prank(policyManager);
        token.setAllowed(carol, true);
        vm.prank(alice);
        token.transfer(carol, 10 * UNIT);
        vm.prank(bob);
        token.burn(25_000_001);
        vm.prank(policyManager);
        token.pause();
        vm.prank(policyManager);
        token.unpause();
        assertEq(token.balanceOf(alice), 940_124_999);
        assertEq(token.balanceOf(bob), 375 * UNIT);
        assertEq(token.balanceOf(carol), 10 * UNIT);
        assertEq(token.totalSupply(), 1325_124_999);
        assertFalse(token.paused());
    }

    function testMetadataAndInitialRoles() public view {
        assertEq(token.name(), "OnChain Atelier Demo Token");
        assertEq(token.symbol(), "OADT");
        assertEq(token.decimals(), 6);
        assertEq(token.balanceOf(alice), 1000 * UNIT);
        assertEq(token.balanceOf(bob), 250 * UNIT);
        assertEq(token.totalSupply(), 1250 * UNIT);
        assertTrue(token.hasRole(token.DEFAULT_ADMIN_ROLE(), admin));
        assertTrue(token.hasRole(token.ISSUER_ROLE(), issuer));
        assertTrue(token.hasRole(token.POLICY_ROLE(), policyManager));
        assertFalse(token.hasRole(token.ISSUER_ROLE(), admin));
        assertFalse(token.hasRole(token.POLICY_ROLE(), admin));
    }

    function testConstructorRejectsInvalidInitialRoles() public {
        vm.expectRevert(TransferPolicy.InvalidRoleAccount.selector);
        new LifecycleToken(address(0), issuer, policyManager);
        vm.expectRevert(TransferPolicy.InvalidRoleAccount.selector);
        new LifecycleToken(admin, address(0), policyManager);
        vm.expectRevert(TransferPolicy.InvalidRoleAccount.selector);
        new LifecycleToken(admin, issuer, address(0));
        vm.expectRevert(TransferPolicy.InvalidRoleAccount.selector);
        new LifecycleToken(admin, admin, policyManager);
        vm.expectRevert(TransferPolicy.InvalidRoleAccount.selector);
        new LifecycleToken(admin, issuer, admin);
    }

    function testMintEmitsStandardTransfer() public {
        vm.expectEmit(true, true, false, true, address(token));
        emit Transfer(address(0), alice, 100_125_000);
        vm.prank(issuer);
        token.mint(alice, 100_125_000);
        assertEq(token.balanceOf(alice), 1100_125_000);
        assertEq(token.totalSupply(), 1350_125_000);
    }

    function testTransferPreservesSupply() public {
        vm.expectEmit(true, true, false, true, address(token));
        emit Transfer(alice, bob, 150_000_001);
        vm.prank(alice);
        assertTrue(token.transfer(bob, 150_000_001));
        assertEq(token.balanceOf(alice), 849_999_999);
        assertEq(token.balanceOf(bob), 400_000_001);
        assertEq(token.totalSupply(), 1250 * UNIT);
    }

    function testBurnEmitsStandardTransferAndChangesSupply() public {
        vm.expectEmit(true, true, false, true, address(token));
        emit Transfer(bob, address(0), 25_000_001);
        vm.prank(bob);
        token.burn(25_000_001);
        assertEq(token.balanceOf(bob), 224_999_999);
        assertEq(token.totalSupply(), 1224_999_999);
    }

    function testZeroTransferAndSelfTransfer() public {
        vm.expectEmit(true, true, false, true, address(token));
        emit Transfer(alice, bob, 0);
        vm.prank(alice);
        token.transfer(bob, 0);
        vm.prank(alice);
        token.transfer(alice, 100 * UNIT);
        assertEq(token.balanceOf(alice), 1000 * UNIT);
        assertEq(token.totalSupply(), 1250 * UNIT);
    }

    function testInvalidAmountAndInsufficientBalance() public {
        vm.expectRevert(LifecycleToken.InvalidAmount.selector);
        vm.prank(issuer);
        token.mint(alice, 0);
        vm.expectRevert(LifecycleToken.InvalidAmount.selector);
        vm.prank(alice);
        token.burn(0);
        vm.expectRevert(
            abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientBalance.selector, alice, 1000 * UNIT, 1001 * UNIT
            )
        );
        vm.prank(alice);
        token.transfer(bob, 1001 * UNIT);
        assertEq(token.totalSupply(), 1250 * UNIT);
    }

    function testZeroReceiverIsRejected() public {
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InvalidReceiver.selector, address(0))
        );
        vm.prank(alice);
        token.transfer(address(0), 1);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InvalidReceiver.selector, address(0))
        );
        vm.prank(issuer);
        token.mint(address(0), 1);
    }

    function testAdminCannotMintWithoutIssuerRole() public {
        bytes32 role = token.ISSUER_ROLE();
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector, admin, role
            )
        );
        vm.prank(admin);
        token.mint(alice, UNIT);
        assertEq(token.totalSupply(), 1250 * UNIT);
    }

    function testGrantRevokeAndRenounceRole() public {
        bytes32 role = token.ISSUER_ROLE();
        vm.prank(admin);
        token.grantRole(role, carol);
        vm.prank(carol);
        token.mint(alice, UNIT);
        vm.prank(admin);
        token.revokeRole(role, carol);
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector, carol, role
            )
        );
        vm.prank(carol);
        token.mint(alice, UNIT);
        vm.prank(issuer);
        token.renounceRole(role, issuer);
        assertFalse(token.hasRole(role, issuer));
        assertEq(token.totalSupply(), 1251 * UNIT);
    }
}
