import { get, update, del } from 'idb-keyval';
import { runtimeHash } from '../../../../packages/sdk/src/contract';
import { createChain, type Call } from './chain';

const key = 'oadt-browser-v1-' + runtimeHash;
type Journal = { seed: string; start: number; calls: Call[] };
function fresh(): Journal {
  return { seed: crypto.randomUUID(), start: Math.floor(Date.now() / 1000), calls: [] };
}

async function open() {
  await update<Journal>(key, (old) => old ?? fresh());
  let journal = (await get<Journal>(key))!;
  const chain = await createChain(journal.seed, journal.start);
  for (const call of journal.calls) await chain.execute(call);
  let current = await chain.snapshot();
  let ticket: { call: Call; id: string; expires: number } | undefined;
  return async (path: string, body: unknown) => {
    const input = body as Parameters<typeof chain.prepare>[0] & {
      method: string;
      id: string;
      hash: string;
    };
    const { state, ...token } = current;
    const head = Number(state.blockNumber);
    if (path === '/lab') {
      switch (input.method) {
        case 'state':
          return state;
        case 'prepare': {
          ticket = undefined;
          if (journal.calls.length >= 100)
            throw Error('Demo limit reached. Reset the demo to continue.');
          const call = chain.prepare(input);
          await chain.execute(call, true);
          ticket = { call, id: crypto.randomUUID(), expires: Date.now() + 60000 };
          return { id: ticket.id };
        }
        case 'submit': {
          if (
            !ticket ||
            ticket.id !== input.id ||
            ticket.call.actor !== input.actor ||
            ticket.expires < Date.now()
          )
            throw Error('Review expired. Review again.');
          const call = { ...ticket.call, time: Math.floor(Date.now() / 1000) };
          ticket = undefined;
          try {
            const hash = await chain.execute(call);
            const next = await chain.snapshot();
            const saved = { ...journal, calls: [...journal.calls, call] };
            await update<Journal>(key, (old) => {
              if (old?.seed !== journal.seed || old.calls.length !== journal.calls.length)
                throw Error('Demo changed in another tab. Reload to continue.');
              return saved;
            });
            journal = saved;
            current = next;
            return { hash };
          } catch (e) {
            session = undefined;
            throw e;
          }
        }
        case 'receipt': {
          const event = chain.entries.find((e) => e.transactionHash === input.hash);
          if (!event) throw Error('Receipt not found');
          return { block: event.blockNumber, blockHash: event.blockHash, hash: input.hash };
        }
      }
    }
    const url = new URL(path, location.origin);
    const base = { snapshot: token.snapshot, indexerStatus: 'synced' };
    switch (url.pathname) {
      case '/api/indexer/status':
        return {
          status: 'synced',
          lag: 0,
          chainHead: head,
          indexedHead: head,
          deploymentMatches: true,
        };
      case '/api/token':
        return { ...base, ...token };
      case '/api/holders':
        return {
          ...base,
          items: state.people
            .filter((p) => p.balance !== '0')
            .map((p) => ({ address: p.address, balanceBaseUnits: p.balance })),
          nextCursor: null,
        };
      case '/api/events': {
        const { tx, type, address, cursor, limit } = Object.fromEntries(url.searchParams);
        const rows = chain.entries.filter(
          (e) =>
            (!tx || e.transactionHash === tx) &&
            (!type || type === e.kind) &&
            (!address ||
              Object.values(e.args).some((v) => String(v).toLowerCase() === address.toLowerCase())),
        );
        const start = cursor
          ? rows.findIndex((e) => e.blockHash + '-' + e.logIndex === cursor) + 1
          : 0;
        const items = rows.slice(start, start + Number(limit || 25));
        const last = items.at(-1);
        return {
          ...base,
          items,
          nextCursor:
            last && start + items.length < rows.length
              ? last.blockHash + '-' + last.logIndex
              : null,
        };
      }
      default:
        throw Error('Unknown demo request');
    }
  };
}

// Serialize EVM checkpoints, review/submit and storage commits.
let session: ReturnType<typeof open> | undefined;
let queue = Promise.resolve();
export function dispatch(path: string, body?: unknown) {
  const result = queue.then(async () => {
    if (path === '/reset') {
      await del(key);
      session = undefined;
      return;
    }
    const handle = await (session ??= open().catch((e) => {
      session = undefined;
      throw e;
    }));
    return handle(path, body);
  });
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
