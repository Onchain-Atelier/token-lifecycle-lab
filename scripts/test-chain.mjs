import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { setTimeout as wait } from 'node:timers/promises';
import { foundry, ROOT } from './tooling.mjs';

export async function deployTestChain(t, { demo = false } = {}) {
  const port = demo ? 18545 : 28545;
  process.env.LAB_PROFILE = demo ? 'demo' : 'test';
  const dir = mkdtempSync(join(tmpdir(), 'oadt-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.LAB_TEST_RUNTIME = dir;
  const { readIdentity, rpc, isPortListening } = await import('./local-rpc.mjs');
  assert.equal(await isPortListening(), false, 'Port ' + port + ' already in use');
  const child = spawn(
    foundry('anvil'),
    [
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--chain-id',
      '31337',
      '--accounts',
      '10',
      '--mnemonic-random',
      '12',
      '--no-cors',
      '--quiet',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const done = new Promise((resolve) => {
    child.once('error', resolve);
    child.once('exit', (code) => resolve(Error('Anvil stopped: ' + code)));
  });
  t.after(async () => {
    child.kill();
    await done;
  });
  for (let i = 0; i < 100; i++) {
    const stopped = await Promise.race([done, wait(100)]);
    if (stopped) throw stopped;
    if (await isPortListening()) break;
  }
  const identity = await readIdentity();
  writeFileSync(join(dir, 'chain-session.json'), JSON.stringify(identity));
  execFileSync(process.execPath, ['scripts/deploy.mjs'], {
    cwd: ROOT,
    stdio: 'inherit',
    timeout: 60000,
  });
  const d = JSON.parse(readFileSync(join(dir, 'deployment.json'), 'utf8'));
  return { d, dir, rpc };
}
