# Architecture and consistency model

[Quick start](../README.md#quick-start) · [API reference](api.md) · [Test scenarios](testing.md)

## One transaction, two views

The dashboard reads both the latest contract state and the verified historical snapshot. Consider Alice sending `0.000001` OADT to Bob. One base unit moves, while total supply remains unchanged. The UI can show the new live balances before the indexed snapshot advances.

```mermaid
sequenceDiagram
    participant UI as React
    participant SDK as Local bridge and SDK
    participant EVM as Anvil
    participant IDX as Indexer
    participant DB as SQLite
    UI->>SDK: Review transfer
    SDK->>EVM: Verify deployment and simulate
    SDK-->>UI: Single-use review ID
    UI->>SDK: Confirm with the same actor
    SDK->>EVM: Recheck, simulate, submit
    EVM-->>UI: Receipt via SDK at block B
    IDX->>EVM: Read blocks and logs through head minus two
    IDX->>EVM: Check supply and balances at the candidate tip
    IDX->>DB: Commit blocks, events and cursor
    UI->>DB: Request transaction events via Fastify
    DB-->>UI: Matching transaction, block height and hash
```

### 1. Contract enforcement

[LifecycleToken](../contracts/src/LifecycleToken.sol) inherits the abstract [TransferPolicy](../contracts/src/TransferPolicy.sol). One contract is deployed. OpenZeppelin's ERC-20 implementation routes balance changes through `_update`. The policy hook runs before the balance mutation.

| Operation | Preconditions | Expected effect |
| --- | --- | --- |
| Mint | Issuer, positive amount, allowed recipient, unpaused | Supply and recipient balance increase |
| Transfer | Both endpoints allowed, sufficient balance, unpaused | Supply stays constant, including self-transfers |
| Delegated transfer | Transfer rules plus sufficient ERC-20 allowance | Source and recipient balances change under the allowance rules |
| Self-burn | Positive amount, sufficient balance, unpaused | Supply falls even if the holder has since been removed from the allowlist |
| Set allowance | Standard ERC-20 approval rules | No balance change. Approval alone cannot bypass transfer policy. |
| Change allowlist or pause | Policy Manager | Emits the corresponding policy event |
| Grant or revoke roles | Role administrator | Changes permissions independently of balances |

The initial Admin, Issuer and Policy Manager are distinct. Later grants may overlap. Alice and Bob start on the allowlist. Carol starts off it. Only the demo UI and bridge treat Observer as read-only. The contract enforces its own caller, role and policy checks.

### 2. Exact amounts and the write path

The [amount utilities](../packages/sdk/src/amounts.ts) accept decimal strings. An input of `150.000001` becomes `150000001n`. Solidity uses `uint256`, TypeScript uses `bigint`, and JSON stores amounts as decimal integer strings. Display formatting uses US digit grouping. Do not feed formatted strings containing commas into the parser.

The [generated ABI](../packages/sdk/src/contract.ts) includes a hash of the deployed runtime bytecode. After an intentional Solidity or compiler change, run `pnpm generate:abi`, inspect the diff, and deploy a fresh instance. The regular verification command detects drift without rewriting the ABI.

The [SDK](../packages/sdk/src/client.ts) checks Anvil identity, chain ID, genesis hash, actor addresses, deployment block, creation receipt, and runtime bytecode. Connection also checks the four ordered seed receipts. These checks detect configuration mistakes on a trusted node. They cannot authenticate a malicious RPC provider.

The [Vite bridge](../apps/web/bridge.ts) accepts same-origin JSON requests on `/lab`. It maps named accounts and allowed operations to the SDK. The browser never supplies an RPC endpoint, private key, or arbitrary calldata. A successful simulation creates a single-use review ID that expires after 60 seconds. The bridge consumes it before submission. A second simulation checks the current state, but a mined transaction can still fail.

### 3. Confirmed history and rollback

The [indexer](../apps/api/src/indexer.ts) processes up to 64 blocks per batch, including empty blocks. It waits until the deployment is eligible, checks the stored tip against the current chain, verifies parent links and matches each log to its block. It orders events by block, transaction index and log index.

The [journal](../apps/api/src/journal.ts) uses one database per deployment.

| Table | Stored identity and purpose |
| --- | --- |
| `deployment` | Chain, genesis hash, contract address and creation provenance bind the file to one deployment |
| `blocks` | Height, hash, parent hash and timestamp let the indexer detect a changed chain |
| `events` | Transaction hash and log index identify a log within this deployment. A foreign key ties it to the block height and hash. |
| `indexer_state` | Head height, head hash, status and update time record progress |

The indexer replays transfers to reconstruct balances, issuance and burning. Transfers from the zero address count as mints. Transfers to it count as burns. Role and policy events reconstruct permissions. Approval logs alone do not reconstruct current allowances.

Before committing, the [chain reader](../apps/api/src/chain.ts) compares replayed supply and every named or observed holder balance to contract reads at the same block height. The indexer rechecks the tip hash and confirmation depth. A single SQLite transaction replaces any discarded suffix, inserts blocks and logs, and updates progress. Failed writes roll back together.

A later poll can still discover a fork. The indexer searches the most recent 32 stored blocks for a common ancestor. If none exists, or the deployment identity changes, it enters `reset_required` and preserves the file. It never silently clears the journal. A previously verified snapshot may remain readable during a temporary outage with an explicit offline status. See [operator recovery](api.md#recovery).

### 4. Dashboard and read consistency

The live SDK reads supply, pause, roles, balances and allowlist membership at the same requested block height. The dashboard polls general data every three seconds and pending receipt events every 1.5 seconds. An indexed receipt must match its transaction hash, block height and block hash. A receipt removed by a fork loses the indexed link.

Fastify returns the snapshot height and hash with data. A paginated request keeps the original block and filter scope. When a reorganization removes that snapshot, discard the cursor and start over. For comparisons across endpoints, require the same snapshot hash. The journal replays history in memory on reads, so this design targets small local deployments.

## Implementation map

- [Bootstrap](../scripts/bootstrap.mjs) verifies dependencies. [Deployment](../scripts/deploy.mjs) creates the contract and seeds state.
- [Demo](../scripts/demo.mjs) orchestrates disposable services. [Web startup](../apps/web/dev.ts) coordinates Fastify and Vite.
- [Scenario tests](../apps/web/day05.test.mjs) compare the independent journal calculation, contract calls, API snapshots and rendered balances.
