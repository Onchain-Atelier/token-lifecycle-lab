import { startApi } from './server.ts';
const { shutdown } = await startApi(new URL('../../../runtime/', import.meta.url), 3001, 8545);
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
