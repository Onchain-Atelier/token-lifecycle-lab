import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';
import { deployTestChain } from '../../scripts/test-chain.mjs';
import { ROOT } from '../../scripts/tooling.mjs';

export async function dashboard(t) {
  const cleanup = [];
  t.after(async () => {
    for (const fn of cleanup.reverse()) await fn();
  });
  const { rpc, d, dir } = await deployTestChain({ after: (fn) => cleanup.push(fn) });
  const mine = () => rpc('anvil_mine', ['0x2']);
  await mine();
  const { isPortListening } = await import('../../scripts/local-rpc.mjs');
  for (const port of [23001, 25173])
    assert.equal(await isPortListening(port), false, 'Port ' + port + ' already in use');
  const server = spawn(process.execPath, ['apps/web/dev.ts'], { cwd: ROOT, stdio: 'inherit' });
  const exit = new Promise((resolve) => server.once('exit', resolve));
  cleanup.push(async () => {
    server.kill('SIGTERM');
    await exit;
  });
  const url = 'http://127.0.0.1:25173';
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error('Development server exited');
    if (
      await fetch(url + '/api/health')
        .then(async (r) => r.ok && (await r.json()).contractAddress === d.contractAddress)
        .catch(() => false)
    ) {
      ready = true;
      break;
    }
    await wait(150);
  }
  assert.ok(ready, 'Test API did not verify the expected deployment');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  cleanup.push(() => browser.close());
  const page = await browser.newPage({
    locale: 'en-US',
    timezoneId: 'America/New_York',
    viewport: { width: 1380, height: 900 },
  });
  const errors = [];
  const checkLanguage = async () => {
    assert.equal(await page.locator('html').getAttribute('lang'), 'en-US');
    const text = await page.locator('body').innerText();
    assert.doesNotMatch(text, /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7ff]/u);
  };
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.setDefaultTimeout(8500);
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const nav = (name) => page.getByRole('link', { name, exact: true }).click();
  const actor = (name) => page.getByLabel('Demo account').selectOption(name);
  const visible = (text) => page.getByText(text, { exact: false }).first().waitFor();
  return { checkLanguage, page, actor, click, nav, visible, errors, mine, rpc, d, dir, url };
}
