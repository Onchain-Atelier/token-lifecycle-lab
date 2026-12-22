import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectLab, decodeTokenEvent } from '../src/index.ts';
import { deployTestChain } from '../../../scripts/test-chain.mjs';

test('isolated Anvil deployment', { timeout: 90000 }, async t => {
  const { d, rpc } = await deployTestChain(t);
  const { alice, bob, carol, issuer, policyManager } = d.accounts;
  const lab = await connectLab(d, 28545);
  async function send(preparation, eventName) {
    const ticket = await preparation;
    const hash = await lab.submitTransaction(ticket);
    await assert.rejects(lab.submitTransaction(ticket), /consumed/);
    const { receipt, events } = await lab.readReceipt(hash);
    assert.equal(receipt.status, 'success');
    assert.equal(events[0].eventName, eventName);
    return events[0].args;
  }

  await t.test('seed, roles and log provenance', async () => {
    assert.equal((await lab.readTokenState()).totalSupply, 1250000000n);
    assert.deepEqual(await Promise.all([alice, bob, carol].map(lab.readBalance)), [1000000000n, 250000000n, 0n]);
    assert.equal(await lab.readPolicy(carol), false);
    assert.equal((await lab.readRoles(issuer)).issuer, true);
    assert.equal((await lab.readRoles(policyManager)).policyManager, true);
    for (const hash of d.seedTransactionHashes) {
      const { receipt } = await lab.readReceipt(hash);
      assert.throws(() => decodeTokenEvent(receipt.logs[0], alice), /emitter/);
    }
  });
  await t.test('mismatched deployment and foreign tickets', async () => {
    for (const patch of [{ genesisHash: d.deploymentBlockHash }, { contractAddress: alice },
      { accounts: { ...d.accounts, alice: bob, bob: alice } }]) {
      await assert.rejects(connectLab({ ...d, ...patch }, 28545), /mismatch/);
    }
    await assert.rejects(connectLab({ ...d, seedTransactionHashes: d.seedTransactionHashes.toReversed() }, 28545),
      /Seed receipt mismatch/);
    await assert.rejects(lab.submitTransaction({ actor: 'issuer', functionName: 'mint' }), /Invalid/);
  });
  await t.test('simulation rejects invalid actions without mining', async () => {
    const height = await rpc('eth_blockNumber');
    await assert.rejects(lab.prepareMint('bob', bob, '1'), /AccessControlUnauthorizedAccount/);
    await assert.rejects(lab.prepareTransfer('alice', carol, '1'), /AccountNotAllowed/);
    await assert.rejects(lab.prepareBurn('alice', '0'), /InvalidAmount/);
    await assert.rejects(lab.prepareBurn('bob', '251'), /ERC20InsufficientBalance/);
    assert.equal(await rpc('eth_blockNumber'), height);
  });
  await t.test('mint, transfer one base unit, burn and reconcile', async () => {
    await send(lab.prepareMint('issuer', alice, '10'), 'Transfer');
    const transfer = await send(lab.prepareTransfer('alice', bob, '0.000001'), 'Transfer');
    assert.equal(transfer.value, 1n);
    await send(lab.prepareBurn('bob', '2'), 'Transfer');
    assert.equal(await lab.readBalance(alice), 1009999999n);
    assert.equal(await lab.readBalance(bob), 248000001n);
    assert.equal((await lab.readTokenState()).totalSupply, 1258000000n);
  });
  await t.test('pause invalidates a prepared transfer, removal still permits self-burn', async () => {
    const ticket = await lab.prepareTransfer('bob', alice, '1');
    const change = change => lab.preparePolicyChange('policyManager', change);
    await send(change({ paused: true }), 'Paused');
    await assert.rejects(lab.submitTransaction(ticket), /EnforcedPause/);
    await assert.rejects(lab.prepareBurn('bob', '1'), /EnforcedPause/);
    await send(change({ paused: false }), 'Unpaused');
    await send(change({ account: bob, allowed: false }), 'AllowlistUpdated');
    await assert.rejects(lab.prepareTransfer('bob', alice, '1'), /AccountNotAllowed/);
    await send(lab.prepareBurn('bob', '1'), 'Transfer');
    await send(change({ account: bob, allowed: true }), 'AllowlistUpdated');
    assert.equal(await lab.readPolicy(bob), true);
  });
  await t.test('grant and revoke issuer', async () => {
    await send(lab.prepareRoleChange('admin', 'issuer', carol, true), 'RoleGranted');
    await send(lab.prepareMint('carol', alice, '1'), 'Transfer');
    await send(lab.prepareRoleChange('admin', 'issuer', carol, false), 'RoleRevoked');
    await assert.rejects(lab.prepareMint('carol', alice, '1'), /AccessControlUnauthorizedAccount/);
    const supply = (await lab.readTokenState()).totalSupply;
    assert.equal(supply, 1258000000n);
    assert.equal(await lab.readBalance(alice) + await lab.readBalance(bob), supply);
  });
  await t.test('missing runtime code blocks pending submissions', async () => {
    const ticket = await lab.prepareBurn('alice', '1');
    await rpc('anvil_setCode', [d.contractAddress, '0x']);
    await assert.rejects(lab.submitTransaction(ticket), /mismatch/);
  });
});
