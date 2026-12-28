// Keep Vite and its compiler in a separate process group on POSIX. A terminal
// interrupt should close Vite before its compiler and temporary database go away.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { deployTestChain } from './test-chain.mjs';
import { ROOT } from './tooling.mjs';

const cleanup = [];
let stopping = false;
let web;
function interrupt() {
  if (stopping) return;
  stopping = true;
  web?.kill('SIGINT');
}
process.on('SIGINT', interrupt);
process.on('SIGTERM', interrupt);

try {
  const { rpc } = await deployTestChain({ after: (fn) => cleanup.push(fn) }, { demo: true });
  if (!stopping) {
    await rpc('anvil_mine', ['0x2']);
    await rpc('evm_setIntervalMining', [2]);
    if (!stopping) {
      web = spawn(process.execPath, ['apps/web/dev.ts'], {
        cwd: ROOT,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      const [code, signal] = await once(web, 'exit');
      if (code !== 0 && !(stopping && signal === 'SIGINT')) {
        throw Error('Dashboard exited with ' + (signal ?? code));
      }
    }
  }
} catch (error) {
  if (!stopping) throw error;
} finally {
  for (const dispose of cleanup.reverse()) await dispose();
}
