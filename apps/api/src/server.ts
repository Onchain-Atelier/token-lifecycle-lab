import { localChain } from './chain.ts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApi } from './api.ts';
import { createIndexer } from './indexer.ts';

export async function startApi(runtime: URL, port: number, rpc: 8545 | 18545 | 28545) {
  const deployment = JSON.parse(readFileSync(new URL('deployment.json', runtime), 'utf8'));
  const index = createIndexer(
    deployment,
    fileURLToPath(new URL('journal.sqlite', runtime)),
    localChain(deployment, rpc),
  );
  const app = buildApi(index);
  let timer: NodeJS.Timeout | undefined;
  let stopping = false;
  let active: Promise<void> | undefined;
  let delay = 1000;

  async function tick() {
    active = index.sync();
    await active;
    const info = index.info();
    if (info.error) console.warn(info.status, info.error);
    if (stopping || info.status === 'reset_required') return;
    delay = info.error ? Math.min(30000, delay * 2) : info.status === 'catching_up' ? 100 : 1000;
    timer = setTimeout(tick, delay);
  }
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    clearTimeout(timer);
    await app.close();
    await active;
    index.close();
  }

  try {
    const url = await app.listen({ host: '127.0.0.1', port });
    console.log('OADT read API', url + '/api/health');

    await tick();
    return { shutdown, deployment };
  } catch (cause) {
    await shutdown();
    throw cause;
  }
}
