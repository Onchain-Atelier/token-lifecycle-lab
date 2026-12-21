// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {LifecycleToken} from "../src/LifecycleToken.sol";

abstract contract TokenTestBase is Test {
    uint256 internal constant UNIT = 1e6;
    address internal admin = makeAddr("admin");
    address internal issuer = makeAddr("issuer");
    address internal policyManager = makeAddr("policyManager");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal spender = makeAddr("spender");
    LifecycleToken internal token;

    function setUp() public virtual {
        token = new LifecycleToken(admin, issuer, policyManager);
        vm.startPrank(policyManager);
        token.setAllowed(alice, true);
        token.setAllowed(bob, true);
        vm.stopPrank();
        vm.startPrank(issuer);
        token.mint(alice, 1000 * UNIT);
        token.mint(bob, 250 * UNIT);
        vm.stopPrank();
    }
}
