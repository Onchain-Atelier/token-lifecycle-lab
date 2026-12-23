import { DatabaseSync } from 'node:sqlite';
import { zeroAddress, type Address, type Hash } from 'viem';
import type { Deployment } from '@onchain-atelier/token-lifecycle-sdk';

export type Block = { height: number; hash: Hash; parent: Hash; timestamp: number };
export type Event = {
  blockNumber: number;
  blockHash: Hash;
  transactionHash: Hash;
  transactionIndex: number;
  logIndex: number;
  type: string;
  args: Record<string, string | boolean>;
};

export function ordered(input: Event[]) {
  const seen = new Map<string, Event>();
  for (const event of input) {
    const key = event.transactionHash + ':' + event.logIndex;
    const old = seen.get(key);
    if (old && JSON.stringify(old) !== JSON.stringify(event)) throw Error('Conflicting log');
    seen.set(key, event);
  }
  return [...seen.values()].sort(
    (a, b) =>
      a.blockNumber - b.blockNumber ||
      a.transactionIndex - b.transactionIndex ||
      a.logIndex - b.logIndex,
  );
}

export function replay(events: Event[]) {
  let minted = 0n,
    burned = 0n,
    paused = false;
  const balances = new Map<Address, bigint>();
  const allowed = new Set<string>();
  const roles = new Map<string, Set<string>>();
  function change(account: Address, delta: bigint) {
    const next = (balances.get(account) ?? 0n) + delta;
    if (next < 0n) throw Error('Negative journal balance');
    balances.set(account, next);
  }
  for (const { type, args } of events) {
    const account = String(args.account);
    switch (type) {
      case 'Transfer': {
        const value = BigInt(args.value);
        if (args.from === zeroAddress) minted += value;
        else change(args.from as Address, -value);
        if (args.to === zeroAddress) burned += value;
        else change(args.to as Address, value);
        break;
      }
      case 'AllowlistUpdated':
        if (args.allowed) allowed.add(account);
        else allowed.delete(account);
        break;
      case 'Paused':
        paused = true;
        break;
      case 'Unpaused':
        paused = false;
        break;
      case 'RoleGranted':
      case 'RoleRevoked': {
        const role = String(args.role);
        const members = roles.get(role) ?? new Set<string>();
        if (type === 'RoleGranted') members.add(account);
        else members.delete(account);
        roles.set(role, members);
      }
    }
  }
  return {
    balances,
    minted,
    burned,
    supply: minted - burned,
    policies: {
      paused,
      allowlist: [...allowed].sort(),
      roles: Object.fromEntries([...roles].map(([k, v]) => [k, [...v].sort()])),
    },
  };
}

export function journal(path: string, d: Deployment) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS deployment(id INTEGER PRIMARY KEY CHECK(id=1), identity TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS blocks(height INTEGER PRIMARY KEY, hash TEXT UNIQUE,
      parent TEXT, timestamp INTEGER, UNIQUE(height, hash));
    CREATE TABLE IF NOT EXISTS events(height INTEGER, hash TEXT, tx TEXT, tx_index INTEGER,
      log_index INTEGER, payload TEXT NOT NULL, PRIMARY KEY(tx,log_index), UNIQUE(height,log_index),
      FOREIGN KEY(height,hash) REFERENCES blocks(height,hash) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS indexer_state(id INTEGER PRIMARY KEY CHECK(id=1),
      height INTEGER, hash TEXT, status TEXT, updated INTEGER);
  `);
  // A database belongs to exactly one chain and contract.
  const identity = JSON.stringify([
    d.chainId,
    d.genesisHash,
    d.contractAddress.toLowerCase(),
    d.deploymentBlock,
    d.deploymentBlockHash,
    d.deploymentTransactionHash,
  ]);
  const row = db.prepare('SELECT identity FROM deployment').get();
  const matches = !row || row.identity === identity;
  function block(height: number) {
    return db.prepare('SELECT * FROM blocks WHERE height=?').get(height) as Block | undefined;
  }
  function history(height: number): Event[] {
    return db
      .prepare('SELECT payload FROM events WHERE height<=? ORDER BY height,tx_index,log_index')
      .all(height)
      .map((r) => JSON.parse(String(r.payload)));
  }
  function head() {
    return db.prepare('SELECT * FROM blocks ORDER BY height DESC LIMIT 1').get() as
      Block | undefined;
  }
  const state = db.prepare('INSERT OR REPLACE INTO indexer_state VALUES(1,?,?,?,?)');
  function save(status: string) {
    const top = head();
    state.run(top?.height ?? null, top?.hash ?? null, status, Date.now());
  }
  function commit(base: number, blocks: Block[], events: Event[], previous?: Block) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (head()?.hash !== previous?.hash) throw Error('Concurrent journal update');
      db.prepare('INSERT OR IGNORE INTO deployment VALUES(1,?)').run(identity);
      if (db.prepare('SELECT identity FROM deployment').get()?.identity !== identity)
        throw Error('Deployment changed');
      db.prepare('DELETE FROM blocks WHERE height>?').run(base);
      const add = db.prepare('INSERT INTO blocks VALUES(?,?,?,?)');
      for (const b of blocks) add.run(b.height, b.hash, b.parent, b.timestamp);
      const log = db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?)');
      for (const e of events)
        log.run(
          e.blockNumber,
          e.blockHash,
          e.transactionHash,
          e.transactionIndex,
          e.logIndex,
          JSON.stringify(e),
        );
      save('verified');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const stopped =
    !matches || db.prepare('SELECT status FROM indexer_state').get()?.status === 'reset_required';
  return {
    block,
    history,
    head,
    commit,
    stopped,
    stop: () => save('reset_required'),
    close: () => db.close(),
  };
}
