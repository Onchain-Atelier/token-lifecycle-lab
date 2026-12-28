# Confirmed OADT history and read API

## Run locally

Use Node 26.15.1 and the root README prerequisites. Run `pnpm install --frozen-lockfile` and `pnpm bootstrap` once. With a fresh runtime, leave `pnpm dev:chain` running in one terminal. In another terminal run `pnpm deploy:seed` once and then `pnpm dev:api`. If the same chain and deployment are already live, start only the API. The server listens on 127.0.0.1:3001. For the UI and API together, run `pnpm dev` instead of `pnpm dev:api`.

For a repeatable, disposable check without touching the demo, use `pnpm test:api`. This starts Anvil on 28545 and uses a temporary database and an ephemeral HTTP port. Do not run it concurrently with `pnpm verify`.

## Read endpoints

| GET path | Result |
| --- | --- |
| /api/health | RPC and deployment readiness, HTTP 503 until a snapshot is usable or during an outage |
| /api/indexer/status | Chain and indexed heads, lag beyond two subsequent blocks, last error and readability |
| /api/token | Token metadata, totalSupplyBaseUnits, mintedBaseUnits and burnedBaseUnits |
| /api/holders | Positive balances ordered by lowercase address |
| /api/events | Newest first by block, transaction and log index. Includes decoded args, transaction hash and block provenance |
| /api/policies | Current allowlist, pause flag and members by bytes32 role ID |

```sh
curl -s http://127.0.0.1:3001/api/health
curl -s http://127.0.0.1:3001/api/token
curl -s 'http://127.0.0.1:3001/api/events?type=Mint&limit=2'
```

After both seed mints have two subsequent blocks, supply and minted are "1250000000", burned is "0". Token quantities are base-unit decimal strings. Divide by 10^6 for display using the SDK. Data responses include snapshot.blockNumber, snapshot.blockHash and indexerStatus.

Holders and events accept limit (1–100, default 25) and cursor. Pass nextCursor unchanged with the same filters. Null means the end. The cursor pins a canonical block even as the tip advances. HTTP 409 requires restarting the list after a fork. Bad inputs return 400. Events accept a full 32-byte transaction hash in `tx`, a full hex address in `address` and a case-sensitive type. Mint, Burn and Transfer are mutually exclusive kinds derived from Transfer logs. Other kinds use ABI event names, e.g. AllowlistUpdated and RoleGranted. Approval logs do not reconstruct allowances.

## Recovery

The indexer uses Node's built-in SQLite driver and one journal per deployment. It stores every block through head minus two, including empty blocks, in batches of up to 64. Each event retains its block hash, transaction index, log index, type and decoded fields in a JSON payload. One deployment per file scopes the transaction hash and log index key. Replayed supply, demo balances and all observed holder balances are compared with historical contract reads before commit. Reads replay the journal in memory, intended for this small lab.

An offline node causes retries up to 30 seconds apart. The running process can serve a previously verified snapshot marked offline. Startup needs successful verification. Errors in replay or reconciliation disable reads until corrected. Shallow forks replace the orphaned suffix transactionally. If the deployment changes or no common ancestor is found within 32 stored blocks, polling stops with reset_required. Data endpoints return 503 when no verified snapshot is available.

Stop the API before maintenance. For a valid live deployment requiring a journal rebuild, preserve the closed database by moving runtime/journal.sqlite to a unique backup path, then restart the API. If SQLite sidecar files exist, inspect the database first. For an entirely new demo, stop both processes and explicitly run `pnpm reset:demo --yes`. That archives a closed journal and removes the local demo manifests. Then restart the chain, seed and API. The archive alone cannot restore the in-memory chain.

## Local verification

Two replay tests cover ordering, duplicates, large integer amounts, self-transfer and invalid balance changes. Eight Anvil cases cover confirmation depth, HTTP routes, pagination, restart, simulated RPC and reconciliation failures, an SQLite trigger abort, alternative chain history, database mismatch and a deep rollback. No public RPC or private keys are required.
