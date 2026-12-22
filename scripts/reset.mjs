import { existsSync, unlinkSync, renameSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { isPortListening } from './local-rpc.mjs';
import { RUNTIME, main } from './tooling.mjs';

main(async () => {
  if (process.argv.slice(2).join(' ') !== '--yes') throw new Error('Stop the chain, then explicitly run pnpm reset:demo --yes to discard local demo manifests.');
  if (await isPortListening()) throw new Error('A process is listening on port 8545. Stop it before reset; no process will be terminated automatically.');
  if (await isPortListening(3001)) throw new Error('Stop the API on port 3001 before reset.');
  const database = join(RUNTIME, 'journal.sqlite');
  if (existsSync(database)) {
    if (['-journal','-wal','-shm'].some(suffix => existsSync(database + suffix)))
      throw new Error('SQLite sidecar present. Inspect and close the database before reset.');
    const archive = mkdtempSync(join(RUNTIME,'archive-'));
    renameSync(database, join(archive,'journal.sqlite'));
    console.log('Saved prior journal in',archive);
  }
  for (const name of ['chain-session.json', 'deployment.json', 'deployment-pending.json', '.deployment.tmp.json']) {
    const path = join(RUNTIME, name);
    if (existsSync(path)) unlinkSync(path);
  }
  console.log('Local lab manifests reset. Start a new chain with pnpm dev:chain.');
});
