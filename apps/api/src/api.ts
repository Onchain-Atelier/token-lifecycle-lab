import { zeroAddress } from 'viem';
import Fastify from 'fastify';
import { abi } from '@onchain-atelier/token-lifecycle-sdk';
import { replay } from './journal.ts';
import type { Indexer } from './indexer.ts';

const types = [
  ...abi.filter((item) => item.type === 'event').map((item) => item.name),
  'Mint',
  'Burn',
];
const paging = {
  limit: { type: 'string', pattern: '^([1-9][0-9]?|100)$' },
  cursor: { type: 'string', maxLength: 768, pattern: '^[A-Za-z0-9_-]+$' },
};
type Query = { limit?: string; cursor?: string; type?: string; tx?: string; address?: string };

function parseCursor(value: string, scope: string) {
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) throw Error();
  const parsed = JSON.parse(bytes.toString());
  if (!Array.isArray(parsed) || parsed.length !== 4) throw Error();
  const [height, hash, key, filter] = parsed;
  if (
    !Number.isSafeInteger(height) ||
    height < 0 ||
    typeof hash !== 'string' ||
    !/^0x[a-f0-9]{64}$/.test(hash) ||
    typeof key !== 'string' ||
    filter !== scope
  )
    throw Error();
  return { height: Number(height), hash: String(hash), key: String(key) };
}

export function buildApi(index: Indexer) {
  const app = Fastify({ ajv: { customOptions: { removeAdditional: false, coerceTypes: false } } });
  const d = index.deployment;
  app.get('/api/health', (_, reply) => {
    const info = index.info();
    return reply.code(info.rpc && info.readable ? 200 : 503).send(info);
  });
  app.get('/api/indexer/status', () => index.info());
  for (const route of ['events', 'holders', 'token', 'policies']) {
    const properties =
      route === 'events'
        ? {
            ...paging,
            type: { type: 'string', enum: types },
            tx: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$' },
            address: { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$' },
          }
        : route === 'holders'
          ? paging
          : {};
    app.get<{ Querystring: Query }>(
      '/api/' + route,
      {
        schema: {
          querystring: { type: 'object', properties, additionalProperties: false },
        },
      },
      (req, reply) => {
        let block = index.tip();
        if (!block) return reply.code(503).send(index.info());
        const { type, cursor } = req.query;
        const address = req.query.address?.toLowerCase();
        const tx = req.query.tx?.toLowerCase();
        const scope = [route, type, address, tx].join(':');
        const limit = Number(req.query.limit ?? 25);
        let key: string | undefined;
        if (cursor) {
          let c;
          try {
            c = parseCursor(cursor, scope);
          } catch {
            return reply.code(400).send({ error: 'Invalid cursor' });
          }
          const saved = index.block(c.height);
          if (!saved || saved.hash !== c.hash || saved.height > block.height)
            return reply.code(409).send({ error: 'Snapshot changed. Restart pagination.' });
          block = saved;
          key = c.key;
        }
        const snapshot = { blockNumber: String(block.height), blockHash: block.hash };
        const common = { snapshot, indexerStatus: index.info().status };
        const events = index.history(block.height);
        function page<T>(rows: T[], identify: (row: T) => string) {
          const start = key === undefined ? 0 : rows.findIndex((row) => identify(row) === key) + 1;
          if (key !== undefined && !start)
            return reply.code(400).send({ error: 'Unknown cursor key' });
          const items = rows.slice(start, start + limit);
          const nextCursor =
            start + limit < rows.length
              ? Buffer.from(
                  JSON.stringify([
                    block!.height,
                    block!.hash,
                    identify(items[items.length - 1]),
                    scope,
                  ]),
                ).toString('base64url')
              : null;
          return { ...common, items, nextCursor };
        }
        if (route === 'events') {
          const rows = events
            .reverse()
            .map((e) => {
              const kind =
                e.type !== 'Transfer'
                  ? e.type
                  : e.args.from === zeroAddress
                    ? 'Mint'
                    : e.args.to === zeroAddress
                      ? 'Burn'
                      : 'Transfer';
              return {
                ...e,
                kind,
                blockNumber: String(e.blockNumber),
                chainId: d.chainId,
                contractAddress: d.contractAddress,
                timestamp: index.block(e.blockNumber)!.timestamp,
              };
            })
            .filter(
              (e) =>
                (!tx || tx === e.transactionHash) &&
                (!type || type === e.kind) &&
                (!address || Object.values(e.args).includes(address)),
            );
          return page(rows, (e) => [e.blockNumber, e.transactionIndex, e.logIndex].join(':'));
        }
        const view = replay(events);
        if (route === 'policies') return { ...common, ...view.policies };
        if (route === 'token')
          return {
            ...common,
            ...d.token,
            totalSupplyBaseUnits: String(view.supply),
            mintedBaseUnits: String(view.minted),
            burnedBaseUnits: String(view.burned),
          };
        const holders = [...view.balances]
          .filter(([, value]) => value > 0n)
          .map(([address, value]) => ({ address, balanceBaseUnits: String(value) }))
          .sort((a, b) => a.address.localeCompare(b.address));
        return page(holders, (h) => h.address);
      },
    );
  }
  return app;
}
