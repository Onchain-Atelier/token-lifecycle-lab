import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { chromium } from 'playwright';

test('Static browser EVM · lifecycle, replay, isolation and reset', async (t) => {
  let url = process.env.LAB_PAGES_URL;
  if (url) {
    assert.match(url, /^https:\/\/[a-z0-9-]+\.pages\.dev$/);
  } else {
    const server = await preview({
      root: import.meta.dirname,
      build: { outDir: 'dist-demo' },
      preview: { host: '127.0.0.1', port: 0 },
    });
    t.after(() => server.close());
    url = 'http://127.0.0.1:' + server.httpServer.address().port;
  }
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (!r.url().startsWith(url + '/') || /^\/(api|lab)\b/.test(new URL(r.url()).pathname))
      errors.push(r.url());
  });
  page.setDefaultTimeout(15000);
  const visible = (text) => page.getByText(text).first().waitFor();
  const nav = (name) => page.getByRole('link', { name, exact: true }).click();
  const actor = (name) => page.getByLabel('Demo account').selectOption(name);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const execute = async (name) => {
    await button('Review ' + name).click();
    await button('Confirm ' + name).click();
    await visible('View indexed activity');
    return page.locator('.receipt code').innerText();
  };
  try {
    await page.goto(url);
    if (process.env.LAB_PAGES_URL) {
      for (const file of ['notices.txt', 'dependencies.txt']) {
        const response = await page.request.get(url + '/' + file);
        assert.equal(response.status(), 200);
        assert.match(await response.text(), /MIT License/);
      }
    }
    await visible('1,250 confirmed');
    await nav('Token Lifecycle');
    await actor('issuer');
    await page.getByLabel('Amount').fill('10.000001');
    const hash = await execute('Mint');
    await actor('alice');
    await page.getByLabel('Recipient').selectOption('carol');
    await page.getByLabel('Amount').fill('5');
    assert.ok(await button('Review Transfer').isDisabled());
    await nav('Policies & Roles');
    await actor('policyManager');
    await page.getByLabel('Account', { exact: true }).selectOption('carol');
    await execute('Allow');
    await nav('Token Lifecycle');
    await actor('alice');
    await page.getByLabel('Recipient').selectOption('carol');
    await page.getByLabel('Amount').fill('5');
    await execute('Transfer');
    await button('Burn').click();
    await page.getByLabel('Amount').fill('2');
    await execute('Burn');
    await nav('Policies & Roles');
    await actor('policyManager');
    await button('Pause control').click();
    await execute('Pause');
    await execute('Resume');
    await actor('admin');
    await button('Roles').click();
    await page.getByLabel('Account', { exact: true }).selectOption('carol');
    await execute('Grant Issuer');
    await execute('Revoke Issuer');
    await page.goto(url + '/events?tx=' + hash);
    await visible('Transaction 0x');
    await page.locator('details summary').first().click();
    await visible(hash);
    await nav('Overview');
    await visible('1,258.000001 confirmed');
    const other = await browser.newPage();
    await other.goto(url);
    await other.getByText('1,250 confirmed').first().waitFor({ timeout: 7000 });
    await page.setViewportSize({ width: 375, height: 812 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    page.once('dialog', (d) => d.accept());
    await button('Reset demo').click();
    await visible('1,250 confirmed');
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log(errors, (await page.locator('body').innerText()).slice(0, 750));
    throw e;
  }
});
