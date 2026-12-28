import { mkdirSync } from 'node:fs';
import { ROOT } from '../../scripts/tooling.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { encodeFunctionData, decodeFunctionResult, zeroAddress } from 'viem';
import { abi, parseTokenAmount } from '@onchain-atelier/token-lifecycle-sdk';
import { dashboard } from './fixture.mjs';

test('Day 05 · representative lifecycle and recovery', { timeout: 180000 }, async (t) => {
  const { d, rpc, page, dir, url, errors, mine, nav, actor, click, visible } = await dashboard(t);
  const db = new DatabaseSync(join(dir, 'journal.sqlite'), { readOnly: true });
  const accounts = ['alice', 'bob', 'carol'].map((n) => d.accounts[n]);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const amount = page.getByLabel('Amount');
  const receipt = page.locator('.receipt');
  const get = async (path) => {
    const r = await fetch(url + '/api/' + path);
    assert.equal(r.status, 200, path);
    return r.json();
  };
  const query = (fn, args = []) => encodeFunctionData({ abi, functionName: fn, args });
  async function read(height, fn, ...args) {
    const data = await rpc('eth_call', [{ to: d.contractAddress, data: query(fn, args) }, height]);
    return decodeFunctionResult({ abi, functionName: fn, data });
  }
  async function sync() {
    const height = Number(BigInt(await rpc('eth_blockNumber'))) - 2;
    for (let i = 0; i < 90; i++) {
      const status = await get('indexer/status');
      if (status.indexedHead === height && status.status === 'synced') return height;
      await wait(100);
    }
    throw Error('Indexer did not reach ' + height);
  }
  // Compute balances independently from raw SQLite rows, not the API projection.
  async function check(stage, expected, paused = false) {
    const height = await sync();
    const tag = '0x' + height.toString(16);
    const block = await rpc('eth_getBlockByNumber', [tag, false]);
    const [token, holders, policy, events] = await Promise.all(
      ['token', 'holders', 'policies', 'events'].map(get),
    );
    for (const view of [token, holders, policy, events])
      assert.deepEqual(view.snapshot, { blockNumber: String(height), blockHash: block.hash });
    const values = expected.map((s) => parseTokenAmount(s));
    const supply = values.reduce((a, b) => a + b);
    const actual = await Promise.all(accounts.map((a) => read(tag, 'balanceOf', a)));
    assert.deepEqual(actual, values);
    assert.equal(await read(tag, 'totalSupply'), supply);
    assert.equal(await read(tag, 'paused'), paused);
    assert.equal(policy.paused, paused);
    assert.equal(token.totalSupplyBaseUnits, String(supply));
    assert.equal(BigInt(token.mintedBaseUnits) - BigInt(token.burnedBaseUnits), supply);
    assert.deepEqual(
      accounts.map((a) =>
        BigInt(holders.items.find((h) => h.address === a)?.balanceBaseUnits ?? 0),
      ),
      values,
    );
    const rows = db
      .prepare('SELECT payload FROM events ORDER BY height,tx_index,log_index')
      .all()
      .map((r) => JSON.parse(r.payload));
    assert.equal(db.prepare('SELECT hash FROM indexer_state').get().hash, block.hash);
    assert.equal(rows.length, events.items.length);
    const sums = new Map();
    for (const { type, args } of rows)
      if (type === 'Transfer') {
        for (const [address, delta] of [
          [args.from, -BigInt(args.value)],
          [args.to, BigInt(args.value)],
        ])
          sums.set(address, (sums.get(address) ?? 0n) + delta);
      }
    assert.equal(sums.get(zeroAddress), -supply);
    assert.deepEqual(
      accounts.map((a) => sums.get(a) ?? 0n),
      values,
    );
    t.diagnostic(
      stage + ' #' + height + ' · ' + expected.join(' / ') + ' · supply ' + supply + ' base units',
    );
  }
  let submitted = 0;
  page.on('request', (r) => {
    if (r.url() === url + '/lab' && r.postDataJSON()?.method === 'submit') submitted++;
  });
  async function execute(action, kind, double = false) {
    const before = submitted;
    await click('Review ' + action);
    await visible('Simulation passed');
    const confirm = button('Confirm ' + action);
    if (double)
      await confirm.evaluate((el) => {
        el.click();
        el.click();
      });
    else await confirm.click();
    await visible('Mined in block');
    const hash = await receipt.locator('code').innerText();
    const chainReceipt = await rpc('eth_getTransactionReceipt', [hash]);
    assert.equal(chainReceipt.status, '0x1');
    assert.equal(submitted, before + 1);
    await visible('Waiting for confirmation');
    assert.equal((await get('events?tx=' + hash)).items.length, 0);
    await mine();
    await sync();
    await visible('View indexed activity');
    const logs = (await get('events?tx=' + hash)).items;
    assert.equal(logs.length, 1);
    assert.equal(logs[0].kind, kind);
    assert.equal(logs[0].blockHash, chainReceipt.blockHash);
    assert.equal(logs[0].transactionHash, hash);
    return hash;
  }
  async function lifecycle(name, target, value) {
    await nav('Token Lifecycle');
    await actor(name);
    if (target) await page.getByLabel('Recipient').selectOption(target);
    else await click('Burn');
    await amount.fill(value);
  }
  async function policies() {
    await nav('Policies & Roles');
    await actor('policyManager');
  }
  const seed = ['1000', '250', '0'],
    issued = ['1100.125', '250', '0'],
    moved = ['950.124999', '400.000001', '0'],
    allowed = ['940.124999', '400.000001', '10'],
    final = ['940.124999', '375', '10'];
  try {
    await page.goto(url);
    await visible('1,250 confirmed');
    await check('0 Seed', seed);
    await lifecycle('issuer', 'alice', '100.125');
    await execute('Mint', 'Mint', true);
    await check('1 Mint', issued);
    await lifecycle('alice', 'bob', '150.000001');
    await execute('Transfer', 'Transfer');
    await check('2 Transfer', moved);

    const countBefore = submitted;
    const head = await rpc('eth_blockNumber');
    await page.getByLabel('Recipient').selectOption('carol');
    await amount.fill('10');
    await visible('Recipient is not on the allowlist');
    assert.ok(await button('Review Transfer').isDisabled());
    assert.equal(submitted, countBefore);
    assert.equal(await rpc('eth_blockNumber'), head);
    // Separate EVM-level denial with explicit gas so estimation doesn't stop submission.
    const failed = await rpc('eth_sendTransaction', [
      {
        from: d.accounts.alice,
        to: d.contractAddress,
        data: query('transfer', [d.accounts.carol, 10000000n]),
        gas: '0x493e0',
      },
    ]);
    const failedReceipt = await rpc('eth_getTransactionReceipt', [failed]);
    assert.equal(failedReceipt.status, '0x0');
    assert.deepEqual(failedReceipt.logs, []);
    await mine();
    await check('3 Denied transfer', moved);
    assert.equal((await get('events?tx=' + failed)).items.length, 0);

    await policies();
    await page.getByLabel('Account', { exact: true }).selectOption('carol');
    await execute('Allow', 'AllowlistUpdated');
    await check('4 Add Carol', moved);
    assert.ok((await get('policies')).allowlist.includes(d.accounts.carol));
    await page.setViewportSize({ width: 390, height: 844 });
    await lifecycle('alice', 'carol', '10');
    await execute('Transfer', 'Transfer');
    await check('5 Transfer to Carol', allowed);
    await page.setViewportSize({ width: 768, height: 1024 });
    await lifecycle('bob', null, '25.000001');
    await execute('Burn', 'Burn');
    await check('6 Burn', final);
    await policies();
    await click('Pause control');
    await execute('Pause', 'Paused');
    await lifecycle('alice', 'bob', '1');
    await visible('paused.');
    assert.ok(await button('Review Transfer').isDisabled());
    await check('7 Pause', final, true);
    await policies();
    await click('Pause control');
    await execute('Resume', 'Unpaused');
    await check('8 Resume', final);
    await nav('Overview');
    await visible('1,325.124999 confirmed');
    for (const [name, value] of [
      ['Alice', '940.124999'],
      ['Bob', '375'],
      ['Carol', '10'],
    ]) {
      const row = page.locator('.row').filter({ hasText: name });
      await row.waitFor();
      assert.equal(await row.locator('.holding b').innerText(), value);
    }
    if (process.env.LAB_CAPTURE) {
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.locator('summary').nth(4).waitFor();
      mkdirSync(join(ROOT, 'reports/day-05'), { recursive: true });
      await page.screenshot({ path: join(ROOT, 'reports/day-05/reconciled.png'), fullPage: true });
    }
    await nav('Events & Audit');
    await page.getByLabel('Event type').selectOption('Transfer');
    await page.locator('summary').nth(1).waitFor();
    assert.equal(await page.locator('summary').count(), 2);

    const snap = await rpc('evm_snapshot');
    await lifecycle('alice', 'bob', '1');
    const orphan = await execute('Transfer', 'Transfer');
    assert.equal(await rpc('evm_revert', [snap]), true);
    await rpc('anvil_mine', ['0x4']);
    await sync();
    await visible('Receipt not found in canonical history');
    assert.equal((await get('events?tx=' + orphan)).items.length, 0);
    assert.equal(await receipt.locator('a').count(), 0);
    await check('Shallow rollback', final);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log((await page.locator('body').innerText()).slice(-850));
    throw e;
  } finally {
    db.close();
  }
});

test(
  'Day 05 · loading, empty results, retry and keyboard validation',
  { timeout: 60000 },
  async (t) => {
    const { page, url, nav, visible, errors, rpc } = await dashboard(t);
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(
      '**/api/token',
      async (route) => {
        await gate;
        await route.continue();
      },
      { times: 1 },
    );
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    try {
      await page.getByRole('status', { name: 'Loading dashboard' }).waitFor();
    } finally {
      release();
    }
    await visible('1,250 confirmed');
    await page.getByLabel('Find holder').fill('nobody');
    await visible('No matching holders');
    await nav('Events & Audit');
    await page.getByLabel('Event type').selectOption('Burn');
    await visible('No confirmed activity');
    await page.route('**/api/events?*', (route) =>
      route.fulfill({ status: 503, json: { error: 'Journal temporarily offline' } }),
    );
    await page.getByLabel('Event type').selectOption('Mint');
    await visible('Journal temporarily offline');
    await page.unroute('**/api/events?*');
    await page.getByRole('alert').getByRole('button', { name: 'Retry' }).click();
    await page.locator('summary').nth(1).waitFor();
    await nav('Token Lifecycle');
    const input = page.getByLabel('Amount');
    const review = page.getByRole('button', { name: 'Review Transfer' });
    const before = await rpc('eth_blockNumber');
    for (const bad of ['-1', '1e6', '0.0000001', '0', '1000.000001']) {
      await input.fill(bad);
      assert.ok(await review.isDisabled());
    }
    await input.fill('0.000001');
    await page.keyboard.press('Tab');
    assert.ok(await review.evaluate((el) => document.activeElement === el));
    await page.keyboard.press('Enter');
    await visible('Simulation passed');
    await input.fill('0.000002');
    assert.equal(await page.getByText('Simulation passed').count(), 0);
    assert.equal(before, await rpc('eth_blockNumber'));
    assert.deepEqual(errors, []);
  },
);

test(
  'Day 05 · exact amounts above Number.MAX_SAFE_INTEGER through browser and SQLite',
  { timeout: 60000 },
  async (t) => {
    const { page, nav, actor, url, click, visible, mine, dir, errors } = await dashboard(t);
    await page.goto(url);
    await visible('1,250 confirmed');
    await nav('Token Lifecycle');
    await actor('issuer');
    await page.getByLabel('Amount').fill('9007199254.740993');
    await visible('9007199254740993 base units');
    await click('Review Mint');
    await visible('Simulation passed');
    await click('Confirm Mint');
    await visible('Mined in block');
    const hash = await page.locator('.receipt code').innerText();
    await mine();
    await visible('View indexed activity');
    const db = new DatabaseSync(join(dir, 'journal.sqlite'), { readOnly: true });
    try {
      const log = JSON.parse(db.prepare('SELECT payload FROM events WHERE tx=?').get(hash).payload);
      assert.equal(log.args.value, '9007199254740993');
    } finally {
      db.close();
    }
    const token = await (await fetch(url + '/api/token')).json();
    assert.equal(token.totalSupplyBaseUnits, '9007200504740993');
    await nav('Overview');
    await visible('9,007,200,504.740993 confirmed');
    await page.setViewportSize({ width: 320, height: 720 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
  },
);
