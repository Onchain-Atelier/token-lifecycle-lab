import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboard } from './fixture.mjs';
import { ROOT } from '../../scripts/tooling.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
test('Day 04 · isolated dashboard', { timeout: 120000 }, async (t) => {
  const { checkLanguage, page, actor, click, nav, visible, errors, mine, url } = await dashboard(t);
  const capture = async (name) => {
    if (process.env.LAB_CAPTURE) {
      await page.waitForFunction(() => {
        const heights = document.querySelector('footer')?.textContent.match(/#(\d+)/g);
        return (
          heights?.length === 3 &&
          heights[0] === heights[2] &&
          Number(heights[1].slice(1)) + 2 === Number(heights[2].slice(1))
        );
      });
      await checkLanguage();
      mkdirSync(join(ROOT, 'reports/dashboard'), { recursive: true });
      await page.screenshot({
        path: join(ROOT, 'reports/dashboard', name + '.png'),
        fullPage: !name.startsWith('mobile'),
      });
    }
  };
  const noOverflow = async () =>
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  async function execute(action) {
    await click('Review ' + action);
    await visible('Simulation passed');
    await click('Confirm ' + action);
    await visible('Mined in block');
    await mine();
    await visible('View indexed activity');
  }
  try {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(url);
    await visible('1,250 confirmed');
    await page.locator('summary').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await capture('overview');
    await click('Switch to dark mode');
    await page.reload();
    await visible('1,250 confirmed');
    await page.locator('summary').first().waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.ok(await page.getByAltText('OnChain Atelier').evaluate((img) => img.naturalWidth > 0));
    await capture('dark');
    await click('Switch to light mode');
    await noOverflow();
    await page.getByLabel('Find holder').fill('Bob');
    assert.equal(await page.locator('.row').count(), 1);
    assert.equal(
      (await page.request.post(url + '/lab', { data: { method: 'state' } })).status(),
      403,
    );
    await nav('Token Lifecycle');
    await page.getByLabel('Amount').fill('0.000001');
    await click('Review Transfer');
    await actor('observer');
    await visible('Observer is read-only');
    assert.equal(await page.getByText('Confirm Transfer').count(), 0);
    await actor('alice');
    await page.getByLabel('Amount').fill('0.000001');
    await click('Review Transfer');
    await visible('Simulation passed');
    await capture('lifecycle');
    await click('Cancel');
    await execute('Transfer');
    await page.locator('.receipt a').click();
    await page.locator('summary').first().waitFor();
    assert.equal(await page.locator('summary').count(), 1);
    await page.locator('summary').click();
    await visible('Transaction index');
    await nav('Token Lifecycle');
    await actor('issuer');
    await page.getByLabel('Amount').fill('10');
    await execute('Mint');
    await actor('bob');
    await click('Burn');
    await page.getByLabel('Amount').fill('2');
    await execute('Burn');
    await nav('Policies & Roles');
    await actor('policyManager');
    await page.getByLabel('Account', { exact: true }).selectOption('carol');
    await execute('Allow');
    await capture('allowlist');
    await click('Pause control');
    await execute('Pause');
    await execute('Resume');
    await actor('admin');
    await click('Roles');
    await page.getByLabel('Account', { exact: true }).selectOption('carol');
    await execute('Grant Issuer');
    await capture('role-granted');
    await execute('Revoke Issuer');
    await capture('policies');
    await nav('Events & Audit');
    await page.getByLabel('Event type').selectOption('Burn');
    await page.locator('summary').first().waitFor();
    await page.locator('summary').first().click();
    await capture('events');
    await nav('Overview');
    await visible('1,258 confirmed');
    for (const width of [320, 390, 430, 550, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1024 });
      for (const name of ['Overview', 'Token Lifecycle', 'Policies & Roles', 'Events & Audit']) {
        await nav(name);
        await page.getByRole('heading', { name, exact: true }).waitFor();
        await page.locator('section').first().waitFor();
        await checkLanguage();
        await noOverflow();
        if (width === 390 && name === 'Overview') await capture('mobile');
        if (width === 768 && name === 'Overview') await capture('tablet');
        await click('Switch to dark mode');
        await checkLanguage();
        await noOverflow();
        if (width === 390 && name === 'Overview') await capture('mobile-dark');
        if (width === 768 && name === 'Policies & Roles') await capture('tablet-dark');
        await click('Switch to light mode');
      }
    }
    await page.setViewportSize({ width: 320, height: 740 });
    await actor('policyManager');
    await noOverflow();
    await page.evaluate(() => localStorage.removeItem('atelier-theme'));
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await visible('Synced');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.deepEqual(errors, []);
  } catch (error) {
    console.log((await page.locator('body').innerText()).slice(0, 900));
    throw error;
  }
});
