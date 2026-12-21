// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {TokenTestBase} from "./TokenTestBase.sol";

contract TokenFuzzTest is TokenTestBase {
    function testFuzzMintTransferBurnAccounting(uint128 issue, uint128 move, uint128 destroy)
        public
    {
        uint256 minted = bound(uint256(issue), 1, type(uint128).max);
        vm.prank(issuer);
        token.mint(alice, minted);
        uint256 moved = bound(uint256(move), 0, token.balanceOf(alice));
        vm.prank(alice);
        token.transfer(bob, moved);
        uint256 burned = bound(uint256(destroy), 1, token.balanceOf(bob));
        vm.prank(bob);
        token.burn(burned);
        assertEq(token.balanceOf(alice), 1000 * UNIT + minted - moved);
        assertEq(token.balanceOf(bob), 250 * UNIT + moved - burned);
        assertEq(token.totalSupply(), 1250 * UNIT + minted - burned);
        assertEq(token.totalSupply(), token.balanceOf(alice) + token.balanceOf(bob));
    }

    function testFuzzSelfTransfer(uint256 amount) public {
        amount = bound(amount, 0, token.balanceOf(alice));
        vm.prank(alice);
        token.transfer(alice, amount);
        assertEq(token.balanceOf(alice), 1000 * UNIT);
        assertEq(token.totalSupply(), 1250 * UNIT);
    }

    function testFuzzDelegatedTransfer(address delegate, uint96 approved, uint96 wanted) public {
        vm.assume(delegate != address(0) && delegate != alice && delegate != bob);
        uint256 value = bound(uint256(wanted), 0, token.balanceOf(alice));
        uint256 limit = bound(uint256(approved), 0, token.balanceOf(alice));
        vm.prank(alice);
        token.approve(delegate, limit);
        if (value > limit) {
            vm.expectRevert(
                abi.encodeWithSignature(
                    "ERC20InsufficientAllowance(address,uint256,uint256)", delegate, limit, value
                )
            );
            vm.prank(delegate);
            token.transferFrom(alice, bob, value);
            assertEq(token.allowance(alice, delegate), limit);
            assertEq(token.balanceOf(alice), 1000 * UNIT);
            assertEq(token.balanceOf(bob), 250 * UNIT);
        } else {
            vm.prank(delegate);
            assertTrue(token.transferFrom(alice, bob, value));
            assertEq(token.allowance(alice, delegate), limit - value);
            assertEq(token.balanceOf(alice), 1000 * UNIT - value);
            assertEq(token.balanceOf(bob), 250 * UNIT + value);
        }
        assertEq(token.totalSupply(), 1250 * UNIT);
    }
}
