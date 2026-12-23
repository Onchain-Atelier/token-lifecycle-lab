import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { connectLab } from '@onchain-atelier/token-lifecycle-sdk';
import { deployTestChain } from '../../../scripts/test-chain.mjs';
import { localChain } from '../src/chain.ts';
import { createIndexer } from '../src/indexer.ts';
import { buildApi } from '../src/api.ts';

test('SQLite and read API on Anvil', { timeout: 90000 }, async (t) => {
  const { d, dir, rpc } = await deployTestChain(t);
  const lab = await connectLab(d, 28545);
  const chain = localChain(d, 28545);
  const path = join(dir, 'journal.sqlite');
  const mine = (n = 2) => rpc('anvil_mine', ['0x' + n.toString(16)]);
  async function send(ticket) {
    return lab.readReceipt(await lab.submitTransaction(await ticket));
  }
  let index = createIndexer(d, path, chain);
  let app = buildApi(index);
  t.after(async () => {
    await app.close();
    index.close();
  });
  async function get(route, code = 200) {
    const result = await app.inject('/api/' + route);
    assert.equal(result.statusCode, code, result.body);
    return result.json();
  }
  async function verified() {
    await index.sync();
    assert.equal(index.info().status, 'synced', JSON.stringify(index.info()));
  }
  await t.test('loopback HTTP, confirmation boundary and seeded policies', async () => {
    const url = await app.listen({ host: '127.0.0.1', port: 0 });
    assert.equal((await fetch(url + '/api/health')).status, 503);
    await verified();
    assert.equal((await get('token')).totalSupplyBaseUnits, '0');
    await mine();
    await verified();
    assert.equal((await get('health')).lag, 0);
    assert.equal((await get('token')).totalSupplyBaseUnits, '1250000000');
    assert.equal((await get('policies')).allowlist.length, 2);
    assert.equal((await get('events?type=Mint&address=' + d.accounts.bob)).items.length, 1);
  });
  await t.test('bounded paging, input validation and read-only routes', async () => {
    const a = await get('holders?limit=1');
    const b = await get('holders?cursor=' + a.nextCursor);
    assert.equal(b.items.length, 1);
    assert.notEqual(a.items[0].address, b.items[0].address);
    for (const route of [
      'events?limit=101',
      'events?type=Foo',
      'events?address=123',
      'holders?cursor=bad',
      'events?cursor=' + a.nextCursor,
      'token?x=1',
    ])
      await get(route, 400);
    assert.equal((await app.inject({ method: 'POST', url: '/api/mint' })).statusCode, 404);
  });
  await t.test('restart preserves the same journal without duplicates', async () => {
    const before = await get('events');
    await app.close();
    index.close();
    index = createIndexer(d, path, chain);
    app = buildApi(index);
    await verified();
    assert.deepEqual(await get('events'), before);
  });
  await t.test(
    'RPC outage and reconciliation failure recover without committing bad data',
    async () => {
      const original = { ...chain };
      const tip = index.tip();
      chain.height = async () => {
        throw Error('offline');
      };
      await index.sync();
      assert.equal((await get('token')).indexerStatus, 'offline');
      await get('health', 503);
      Object.assign(chain, original);
      await mine();
      chain.reconcile = async () => {
        throw Error('Balance mismatch');
      };
      await index.sync();
      await get('token', 503);
      assert.equal(index.info().indexedHash, tip.hash);
      Object.assign(chain, original);
      await verified();
    },
  );
  await t.test('failed event insertion rolls back block and cursor together', async () => {
    const db = new DatabaseSync(path);
    const tip = index.tip();
    try {
      db.exec(
        "CREATE TRIGGER reject_log BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'test failure'); END",
      );
      await send(lab.prepareTransfer('alice', d.accounts.alice, '1'));
      await mine();
      await index.sync();
      assert.equal(index.info().status, 'error');
      assert.equal(index.info().indexedHash, tip.hash);
      assert.equal(db.prepare('SELECT hash FROM indexer_state').get().hash, tip.hash);
    } finally {
      db.exec('DROP TRIGGER IF EXISTS reject_log');
      db.close();
    }
    await verified();
    assert.equal((await get('events?type=Transfer')).items.length, 1);
  });
  await t.test('shallow fork removes stale logs, policies, roles and cursors', async () => {
    const snap = await rpc('evm_snapshot');
    await send(lab.prepareBurn('bob', '1'));
    await send(lab.prepareRoleChange('admin', 'issuer', d.accounts.carol, true));
    await send(lab.preparePolicyChange('policyManager', { paused: true }));
    await mine();
    await verified();
    assert.equal((await get('token')).burnedBaseUnits, '1000000');
    assert.equal((await get('policies')).paused, true);
    const cursor = (await get('events?limit=1')).nextCursor;
    await mine();
    await verified();
    await get('events?cursor=' + cursor);
    assert.equal(await rpc('evm_revert', [snap]), true);
    await send(lab.prepareTransfer('alice', d.accounts.bob, '2'));
    await mine();
    await verified();
    await get('events?cursor=' + cursor, 409);
    assert.equal((await get('events?type=Burn')).items.length, 0);
    assert.equal((await get('events?type=Transfer&address=' + d.accounts.bob)).items.length, 1);
    const policy = await get('policies');
    assert.equal(policy.paused, false);
    assert.ok(!Object.values(policy.roles).flat().includes(d.accounts.carol));
    assert.equal((await get('token')).burnedBaseUnits, '0');
  });
  await t.test('wrong database identity refuses startup and leaves original intact', async () => {
    const other = createIndexer({ ...d, contractAddress: d.accounts.bob }, path, chain);
    assert.equal(other.info().status, 'reset_required');
    other.close();
    await verified();
  });
  await t.test('deep rollback halts and preserves reset requirement on restart', async () => {
    const snap = await rpc('evm_snapshot');
    await mine(38);
    await verified();
    await rpc('evm_revert', [snap]);
    await index.sync();
    assert.equal((await get('indexer/status')).status, 'reset_required');
    await get('events', 503);
    const reopened = createIndexer(d, path, chain);
    assert.equal(reopened.info().status, 'reset_required');
    reopened.close();
  });
});
