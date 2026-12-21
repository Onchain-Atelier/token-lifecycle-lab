import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { isPortListening, readIdentity } from './local-rpc.mjs';
import { RUNTIME, foundry, main } from './tooling.mjs';

main(async () => {
  if (await isPortListening())
    throw new Error(
      'Port 8545 is in use. Stop the existing service; this script will not attach to it.',
    );
  mkdirSync(RUNTIME, { recursive: true });
  const sessionPath = join(RUNTIME, 'chain-session.json');
  for (const name of ['chain-session.json', 'deployment.json', 'deployment-pending.json']) {
    if (existsSync(join(RUNTIME, name)))
      throw new Error(
        'Existing lab state. Stop the old chain and run pnpm reset:demo --yes before starting a fresh chain.',
      );
  }
  const child = spawn(
    foundry('anvil'),
    [
      '--host',
      '127.0.0.1',
      '--port',
      '8545',
      '--chain-id',
      '31337',
      '--accounts',
      '10',
      '--mnemonic-random',
      '12',
      '--block-time',
      '2',
      '--no-cors',
      '--quiet',
    ],
    { stdio: ['ignore', 'inherit', 'inherit'] },
  );
  const exit = new Promise((resolve) => {
    child.once('error', (error) => resolve({ error }));
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  let started = false;
  const stop = () => {
    if (!child.killed && child.exitCode === null && child.signalCode === null)
      child.kill('SIGTERM');
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    for (let attempt = 0; attempt < 30; attempt++) {
      const result = await Promise.race([exit, wait(500).then(() => null)]);
      if (result !== null)
        throw new Error(
          `Anvil stopped before readiness: ${result.error?.message ?? result.code ?? result.signal}`,
        );
      let identity;
      try {
        identity = await readIdentity();
      } catch {
        continue;
      }
      writeFileSync(
        sessionPath,
        JSON.stringify({ ...identity, startedAt: new Date().toISOString() }, null, 2) + '\n',
        { flag: 'wx' },
      );
      started = true;
      console.log('Local Anvil is ready: http://127.0.0.1:8545 (chain 31337).');
      console.log('Keep this terminal open; run pnpm deploy:seed in a second terminal.');
      break;
    }
    if (!started) throw new Error('Anvil never became ready.');
    const result = await exit;
    if (
      result.error ||
      (result.code !== 0 && result.signal !== 'SIGTERM' && result.signal !== 'SIGINT')
    ) {
      throw new Error(`Anvil exited: ${result.error?.message ?? result.code ?? result.signal}`);
    }
  } finally {
    stop();
  }
});
