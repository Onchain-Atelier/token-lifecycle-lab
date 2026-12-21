// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {LifecycleToken} from "../src/LifecycleToken.sol";
import {TokenTestBase} from "./TokenTestBase.sol";

contract LifecycleHandler is Test {
    LifecycleToken public immutable token;
    address private immutable issuer;
    address private immutable alice;
    address private immutable bob;
    uint256 public minted;
    uint256 public burned;

    constructor(LifecycleToken token_, address issuer_, address alice_, address bob_) {
        token = token_;
        issuer = issuer_;
        alice = alice_;
        bob = bob_;
    }

    function issue(uint256 amount, bool toAlice) external {
        amount = bound(amount, 1, 1_000_000 * 1e6);
        vm.prank(issuer);
        token.mint(toAlice ? alice : bob, amount);
        minted += amount;
    }

    function move(uint256 amount, bool fromAlice) external {
        address from = fromAlice ? alice : bob;
        address to = fromAlice ? bob : alice;
        amount = bound(amount, 0, token.balanceOf(from));
        vm.prank(from);
        token.transfer(to, amount);
    }

    function destroy(uint256 amount, bool fromAlice) external {
        address from = fromAlice ? alice : bob;
        uint256 balance = token.balanceOf(from);
        if (balance == 0) return;
        amount = bound(amount, 1, balance);
        vm.prank(from);
        token.burn(amount);
        burned += amount;
    }
}

contract TokenInvariantTest is TokenTestBase {
    LifecycleHandler internal handler;

    function setUp() public override {
        super.setUp();
        handler = new LifecycleHandler(token, issuer, alice, bob);
        bytes4[] memory selectors = new bytes4[](3);
        selectors[0] = handler.issue.selector;
        selectors[1] = handler.move.selector;
        selectors[2] = handler.destroy.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
        targetContract(address(handler));
    }

    function invariantSupplyEqualsAllTrackedBalances() public view {
        assertEq(token.totalSupply(), token.balanceOf(alice) + token.balanceOf(bob));
        assertEq(token.totalSupply(), 1250 * UNIT + handler.minted() - handler.burned());
    }
}
