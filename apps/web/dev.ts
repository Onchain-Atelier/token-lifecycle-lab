import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { startApi } from '../api/src/server.ts';
import { bridge } from './bridge.ts';

const test = process.env.LAB_TEST_RUNTIME;
const runtime = test ? pathToFileURL(test + '/') : new URL('../../runtime/', import.meta.url);
const demo = process.env.LAB_PROFILE === 'demo';
const port = test ? (demo ? 15173 : 25173) : 5173;
const apiPort = test ? (demo ? 13001 : 23001) : 3001;
const rpc = test ? (demo ? 18545 : 28545) : 8545;
const host = '127.0.0.1';
async function start() {
  const api = await startApi(runtime, apiPort, rpc);
  try {
    const middleware = await bridge(api.deployment, rpc, host + ':' + port);
    const web = await createServer({
      root: fileURLToPath(new URL('./', import.meta.url)),
      plugins: [
        {
          name: 'local-lab',
          configureServer(server) {
            server.middlewares.use(middleware);
          },
        },
      ],
      server: {
        host,
        port,
        strictPort: true,
        cors: false,
        proxy: { '/api/': 'http://' + host + ':' + apiPort },
      },
    });
    await web.listen();
    web.printUrls();
    let closing = false;
    async function stop() {
      if (closing) return;
      closing = true;
      await web.close();
      await api.shutdown();
    }
    return stop;
  } catch (e) {
    await api.shutdown();
    throw e;
  }
}
export const stop = await start();
if (import.meta.main) {
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
