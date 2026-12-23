import { loadDeployment } from '@onchain-atelier/token-lifecycle-sdk';
import { localChain, safe } from './chain.ts';
import { journal, ordered, replay, type Block } from './journal.ts';

export function createIndexer(
  input: unknown,
  path: string,
  source?: ReturnType<typeof localChain>,
) {
  const deployment = loadDeployment(input);
  const first = safe(BigInt(deployment.deploymentBlock));
  const chain = source ?? localChain(deployment);
  const db = journal(path, deployment);
  let status = db.stopped ? 'reset_required' : 'starting';
  let error: string | null = db.stopped ? 'Check deployment and rebuild journal' : null;
  let chainHead: number | null = null;
  let verified: Block | undefined;
  let rpc = false,
    matching: boolean | null = null;
  let running: Promise<void> | undefined;

  function reset(reason: string) {
    verified = undefined;
    db.stop();
    status = 'reset_required';
    error = reason;
  }
  async function poll() {
    if (status === 'reset_required') return;
    let offline = true;
    try {
      const head = await chain.height();
      chainHead = head;
      rpc = true;
      matching =
        head >= first &&
        (await chain.block(first)).hash === deployment.deploymentBlockHash &&
        (await chain.identity());
      if (!matching) return reset('Deployment identity mismatch');
      const target = head - 2;
      const previous = db.head();
      let base = first - 1;
      if (previous) {
        if (previous.height > target) verified = undefined;
        const floor = Math.max(first, previous.height - 31);
        let ancestor: Block | undefined;
        for (let n = Math.min(head, previous.height); n >= floor; n--) {
          const saved = db.block(n);
          const canonical = await chain.block(n).catch((cause) => {
            if (cause.name !== 'BlockNotFoundError') throw cause;
            return undefined;
          });
          if (saved && saved.hash === canonical?.hash) {
            ancestor = saved;
            break;
          }
          verified = undefined;
        }
        if (!ancestor) return reset('No common ancestor within 32 stored blocks');
        base = Math.min(ancestor.height, target);
      }
      offline = false;
      const end = Math.min(target, base + 64);
      if (end < first) {
        if (previous) db.commit(first - 1, [], [], previous);
        verified = undefined;
        status = 'waiting';
        error = null;
        return;
      }

      const blocks: Block[] = [];
      let last = db.block(base);
      for (let n = base + 1; n <= end; n++) {
        const b = await chain.block(n);
        if (last ? b.parent !== last.hash : b.hash !== deployment.deploymentBlockHash)
          throw Error('Chain changed during scan');
        blocks.push(b);
        last = b;
      }
      if (!last) throw Error('Missing journal tip');
      const events = ordered(end > base ? await chain.logs(base + 1, end) : []);
      for (const e of events) {
        if (blocks[e.blockNumber - base - 1]?.hash !== e.blockHash)
          throw Error('Log provenance mismatch');
      }
      const view = replay([...db.history(base), ...events]);
      await chain.reconcile(end, view.supply, view.balances);
      if ((await chain.block(end)).hash !== last.hash || (await chain.height()) < end + 2)
        throw Error('Chain changed before commit');
      if (blocks.length || previous?.height !== end) db.commit(base, blocks, events, previous);
      verified = last;
      status = end === target ? 'synced' : 'catching_up';
      error = null;
    } catch (cause) {
      if (
        cause instanceof Error &&
        ['TransactionReceiptNotFoundError', 'BlockNotFoundError'].includes(cause.name) &&
        offline
      ) {
        matching = false;
        return reset('Deployment is missing');
      }
      const unavailable =
        offline ||
        /HttpRequestError|TimeoutError|fetch failed|ECONNREFUSED/.test(
          cause instanceof Error ? cause.name + cause.message : '',
        );
      if (!unavailable) verified = undefined;
      rpc = !unavailable;
      status = unavailable ? 'offline' : 'error';
      error = unavailable ? 'RPC unavailable' : String(cause).split('\n')[0].slice(0, 160);
    }
  }
  function sync() {
    running ??= poll().finally(() => {
      running = undefined;
    });
    return running;
  }
  function info() {
    const head = db.head();
    return {
      status,
      error,
      rpc,
      deploymentMatches: matching,
      chainId: deployment.chainId,
      contractAddress: deployment.contractAddress,
      chainHead,
      indexedHead: head?.height ?? null,
      indexedHash: head?.hash ?? null,
      requiredSubsequentBlocks: 2,
      lag: chainHead === null ? null : Math.max(0, chainHead - 2 - (head?.height ?? first - 1)),
      readable: !!verified,
    };
  }
  return {
    sync,
    info,
    deployment,
    tip: () => verified,
    block: db.block,
    history: db.history,
    close: db.close,
  };
}
export type Indexer = ReturnType<typeof createIndexer>;
