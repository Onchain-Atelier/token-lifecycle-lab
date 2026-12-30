<p align="center">
  <img src="apps/web/public/onchain-atelier.png" width="380" alt="OnChain Atelier">
</p>

# Token Lifecycle Lab

[![Open live demo](https://img.shields.io/badge/Live_demo-Open_dashboard-6934c8)](https://token-lifecycle-lab.pages.dev/)
[![Version 0.1.0](https://img.shields.io/badge/version-0.1.0-007ec6)](package.json)
[![Node.js 26.15.1](https://img.shields.io/badge/Node.js-26.15.1-43853d)](.node-version)
[![pnpm 10.34.10](https://img.shields.io/badge/pnpm-10.34.10-f69220)](package.json)
[![Foundry v1.11.0](https://img.shields.io/badge/Foundry-v1.11.0-7254bf)](#quick-start)
[![MIT License](https://img.shields.io/badge/license-MIT-007ec6)](LICENSE)

**Live Demo** · [https://token-lifecycle-lab.pages.dev/](https://token-lifecycle-lab.pages.dev/)

**Requires** Node.js 24–26, pnpm 10.34.10, Foundry and Git. The badges show the current version and tested tool versions.

**Follow an ERC-20 transaction from a browser click to a verified balance.** Mint a test token, try a transfer that policy blocks, then change the policy and inspect the successful transaction. The lab runs a real EVM on your machine and checks its event history against the contract.

[Product and solution](#product-and-solution) · [Browser demo](#browser-demo) · [Quick start](#quick-start) · [Guided tour](#guided-tour) · [Architecture](#architecture) · [API](#read-api) · [Testing](#testing) · [Troubleshooting](#troubleshooting) · [License](#license)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
  <img src="docs/screenshots/overview.png" alt="Overview of 1,250 OADT shared between Alice and Bob, with the confirmed block and recent events">
</picture>

*The seeded dashboard shows 1,000 OADT for Alice and 250 for Bob. Live supply comes from the contract. Confirmed supply comes from replaying indexed events.*

> [!IMPORTANT]
> OADT has no monetary value. Never connect a funded wallet. The local Anvil workflow uses unlocked accounts. Keep Anvil, the development server and the API on loopback.

## Browser demo

[Open the live demo](https://token-lifecycle-lab.pages.dev/) to run the same Solidity bytecode in your browser with EthereumJS. No wallet or installation is required. Try a transfer from Alice to Carol, change Carol’s eligibility as Policy Manager, and repeat the transfer. Open Events & Audit to inspect the resulting transaction.

After installing Node.js and pnpm, run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build:demo
pnpm preview:demo
```

Open the local URL printed by Vite. Each browser profile gets a separate test chain. Reloading replays the transactions saved in IndexedDB. **Reset demo** clears that history and creates new accounts. Reset after 100 submitted operations. Use one tab at a time.

Browser blocks are final immediately. Use the [Anvil workflow](#quick-start) for two-block confirmation, chain reorganizations, the REST API and SQLite. See [static deployment](docs/browser-demo.md) for Cloudflare Pages settings.

## Product and solution

How can an issuer control who receives a token and verify balances after a transfer? The lab connects two OnChain Atelier concepts through a single transfer.

**Product · [Digital Asset Platform](https://onchain-atelier.com/products/digital-asset-platform)**

The platform concept connects issuance, transfer permissions, and redemption. The lab demonstrates how an issuer and a policy manager can share responsibility for a token. In the [guided tour](#guided-tour), the issuer mints tokens for Alice. The policy manager then makes Carol eligible to receive them. That approval changes no balances. Alice still has to initiate the transfer.

**Solution · [Digital Asset Finance](https://onchain-atelier.com/solutions/digital-asset-finance)**

For an asset administrator, the next question is whether the ownership records match the contract. Follow Alice’s transfer from its receipt to the confirmed event history, then compare the balances reconstructed from those events with the balances reported by the contract. The [architecture guide](docs/architecture.md) explains how the indexer handles a change in chain history.

Both concepts are in the research stage. The lab uses a local allowlist to model eligibility. Identity verification, payment settlement, and redemption for real assets are outside its scope.

## Features

| Capability | What you can verify |
| --- | --- |
| Issuance and burning | Only an issuer can mint. A holder can burn only their own balance. |
| Transfer policy | Allow or remove an account, pause balance changes, and see which operations the contract rejects. |
| Role separation | Change the active account and grant or revoke permissions independently of token ownership. |
| Exact amounts | Send `0.000001` OADT, one base unit. The SDK uses `bigint` and the API returns decimal strings. |
| Audit trail | Trace a receipt to its transaction, originating contract, block hash, and log index. |
| Recovery | Restart the indexer, replay a shallow fork, and detect when a manual rebuild is necessary. |
| Responsive UI | Switch themes, search holders, and review activity on [tablet](docs/screenshots/tablet.png) or [mobile](docs/screenshots/mobile.png). |

## Quick start

### 1. Prepare the toolchain

Use a macOS or Linux shell. The local verification environment was macOS on Apple Silicon. For the closest match, use the versions below.

| Tool | Tested version | Purpose |
| --- | --- | --- |
| [Node.js](https://nodejs.org/en/download) | `26.15.1` from [`.node-version`](.node-version) | Runs TypeScript directly and provides SQLite |
| [pnpm](https://pnpm.io/installation) | `10.34.10` | Installs all four workspace projects |
| [Git](https://git-scm.com/downloads) | `2.54.0` | Fetches the Solidity libraries |
| [Foundry](https://getfoundry.sh/introduction/installation/) | `v1.11.0` | Forge compiles and tests, Anvil runs the chain, Cast encodes calls |
| [Google Chrome](https://www.google.com/chrome/) | Installed desktop browser | Required by the Playwright tests only |

If Node.js, npm, Git, and the Foundry installer are already available, you can select the matching tools with the following commands. These update your user toolchain. Skip them if the required versions are installed.

```sh
npm install --global pnpm@10.34.10
export PATH="$HOME/.foundry/bin:$PATH"
foundryup --install v1.11.0
```

### 2. Install and compile

Use **Code → Local → HTTPS** on the repository page to copy the clone URL. Run the commands below and paste the URL at the prompt. If you already have the source, start in the directory containing `pnpm-workspace.yaml` and skip the clone block.

```sh
printf 'Repository URL: '
read -r REPOSITORY_URL
git clone "$REPOSITORY_URL" token-lifecycle-lab
cd token-lifecycle-lab
```

From the project root, run the following commands in order.

```sh
pnpm check:env
pnpm install --frozen-lockfile
pnpm bootstrap
```

The first installation needs access to the npm registry, GitHub, and the Solidity compiler download service. Bootstrap checks the source URL, release tag, commit ID, and working tree for [both Solidity dependencies](contracts/dependencies.json), then builds with Solidity `0.8.30`. A successful first build prints `Compiler run successful!`. A repeat build can skip unchanged files.

### 3. Start the lab

```sh
pnpm demo
```

Open **[http://127.0.0.1:15173](http://127.0.0.1:15173)** after the terminal prints the local URL. Use the exact host shown. The development bridge verifies the request origin.

This one command starts Anvil, deploys the contract, seeds the accounts, creates a temporary SQLite journal, and starts the API and UI. No wallet extension, private key, external RPC service, database installation, or `.env` file is required.

**Check your first run.** The header should say **Synced**, the chain ID should be `31337`, and live and confirmed supply should both reach **1,250 OADT**. To check from a second terminal, run:

```sh
curl -fsS http://127.0.0.1:13001/api/health
curl -fsS http://127.0.0.1:13001/api/token
```

**Stop with Ctrl+C** in the original terminal. The demo discards its temporary state. Each run creates new addresses and hashes. For a chain you can keep running while restarting the dashboard, see [Developer workflow](#developer-workflow).

## Guided tour

Use the account selector in the upper right. It chooses a local test signer. It does not authenticate a user. Each write requires **Review** and **Confirm**. Review simulates the call without submitting a transaction.

### Transfer one base unit

1. Leave **Alice** selected. Open **Token Lifecycle → Transfer**.
2. Select **Bob** and enter `0.000001`. Click **Review Transfer**.
3. Verify the screen shows **1 base unit** and **Simulation passed**. Click **Confirm Transfer** once.
4. Wait for **View indexed activity**. Alice now holds `999.999999` OADT and Bob holds `250.000001`. Total supply is unchanged.

![Alice reviewing a transfer of one base unit to Bob before signing](docs/screenshots/transfer.png)

### Change a policy and inspect the result

Choose **Issuer** and mint `10` OADT to Alice. Next, as **Bob**, burn `2` OADT. Try sending a token to **Carol** from Alice. The recipient check prevents submission because Carol is outside the allowlist.

Switch to **Policy Manager → Policies & Roles → Allowlist**, select **Carol**, review and confirm. Alice can now transfer to Carol. The policy change itself moves no tokens. The next available action becomes **Remove**.

![Policy Manager viewing Carol's new allowlist status and the transaction receipt](docs/screenshots/allowlist.png)

For a separate permission check, select **Admin → Roles**, grant **Issuer** to Carol, then revoke it. [View the role assignment](docs/screenshots/roles.png). Granting a role and allowing an address to receive tokens are independent decisions.

### Read the audit log

Open **Events & Audit**, filter by **Burn**, and expand the row. In this run Bob burned `2` OADT. The raw event is `Transfer` to the zero address, and the stored value is `2000000`. The transaction hash identifies the transaction. The log index distinguishes multiple events in it.

![Expanded Burn row showing UTC time, transaction and block hashes, zero-address destination and base-unit amount](docs/screenshots/burn.png)

The screenshots follow one sample session. The [full acceptance scenario](docs/testing.md) uses a separate deployment and different amounts.

## Architecture

```mermaid
flowchart LR
  UI[React dashboard] -->|Review and confirm| Bridge[Vite local bridge]
  Bridge --> SDK[TypeScript SDK / viem]
  SDK -->|Simulate, submit, read| EVM[Anvil / LifecycleToken]
  EVM -->|Blocks and logs| Indexer[Indexer]
  Indexer -->|Reconcile at the same block| EVM
  Indexer -->|Atomic commit| DB[(SQLite)]
  DB --> API[Fastify read API]
  API -->|Confirmed snapshots| UI
```

**Live and confirmed data answer different questions.** A transaction receipt shows that a transaction was mined. The indexer processes block `B` when the head reaches at least `B + 2`. Before committing, it checks replayed supply and balances against contract reads at that height. The UI links a receipt to its indexed event only when the transaction hash, block number, and block hash agree.

**Why can lag be zero when the indexer is behind?** With a head of 102, block 100 is the latest eligible block. If the indexer has stored block 100, its lag is zero. Two later blocks reduce exposure to reorganizations but cannot guarantee finality.

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Contract | [LifecycleToken](contracts/src/LifecycleToken.sol) · [TransferPolicy](contracts/src/TransferPolicy.sol) | OpenZeppelin ERC-20, role checks, pause and allowlist rules |
| SDK | [Client](packages/sdk/src/client.ts) · [Amounts](packages/sdk/src/amounts.ts) | Verify deployment identity, simulate, sign through Anvil, decode receipts |
| Indexer | [Chain reader](apps/api/src/chain.ts) · [Indexer](apps/api/src/indexer.ts) · [Journal](apps/api/src/journal.ts) | Verify lineage, store canonical logs, replay balances and recover from forks |
| API | [Fastify routes](apps/api/src/api.ts) | Serve read-only snapshots and cursor-based lists |
| Browser | [React views](apps/web/src/main.tsx) · [Transaction forms](apps/web/src/actions.tsx) · [Local bridge](apps/web/bridge.ts) | Show live and indexed data, review operations, track receipts |

Read the [technical design](docs/architecture.md) for contract invariants, transaction boundaries, storage keys, and recovery behavior.

## Read API

The demo serves these routes at `http://127.0.0.1:13001`. The dashboard proxies them under `/api/`. Fastify exposes no transaction submission endpoint.

| GET route | Response |
| --- | --- |
| `/api/health` | RPC, deployment match, and snapshot readiness |
| `/api/indexer/status` | Head, indexed height and hash, confirmation depth, lag, and errors |
| `/api/token` | Metadata, total supply, minted and burned base units |
| `/api/holders` | Positive balances in ascending address order |
| `/api/policies` | Allowlist, pause flag and role members |
| `/api/events` | Newest confirmed events first, with decoded arguments and provenance |

```sh
curl -fsS 'http://127.0.0.1:13001/api/holders?limit=2'
curl -fsS 'http://127.0.0.1:13001/api/events?type=Mint&limit=1'
```

For a fresh demo, the first command returns two holders. The second returns Bob's mint of `250000000` base units. Pass `nextCursor` as `cursor` with the same filters for the next page. A `409` means the snapshot changed and you should restart pagination. See [API filters, status codes and recovery](docs/api.md).

## Testing

Run commands from the repository root after installation. **`pnpm verify:all`** runs the core checks followed by the browser suite. Chrome must be installed locally. Tests create fresh deployments on dedicated ports. Run one verification command at a time.

| Command | What it checks |
| --- | --- |
| `pnpm check:docs` | Local Markdown links, image files, and README commands |
| `pnpm test` | SDK, exact amounts, manifest validation, RPC identity, and event replay |
| `pnpm test:contracts` | Solidity unit, fuzz, and invariant tests |
| `pnpm test:api` | Journal unit tests and an isolated API deployment |
| `pnpm test:integration` | SDK and API against Anvil, including restart, rollback, and error cases |
| `pnpm test:demo` | Static browser EVM, persistence, isolation and reset in Chrome |
| `pnpm test:web` | Chrome dashboard flow, themes, and eight viewport widths |
| `pnpm test:e2e` | Browser suite including denied operations, exact amounts, retries, and chain reconciliation |
| `pnpm verify` | Web build, formatting, unit and contract tests, generated ABI check, type checks, and integration tests |
| `pnpm verify:all` | Full local verification including the Chrome suite |

The [CI workflow](.github/workflows/ci.yml) runs `pnpm verify`. Browser tests run separately. For a human-readable reference, compare the final balances in the [verification guide](docs/testing.md) against the [captured result](docs/screenshots/reconciled.png).

## Developer workflow

Use this mode for SDK work or to restart the API without reseeding. It keeps deployment files in `runtime/`. **The chain itself lives in memory.**

| Mode | Anvil | API | Web |
| --- | ---: | ---: | ---: |
| `pnpm demo` | 18545 | 13001 | 15173 |
| Developer-managed | 8545 | 3001 | 5173 |
| Browser tests | 28545 | 23001 | 25173 |

In terminal A, run `pnpm dev:chain` and wait for **Local Anvil is ready**. Leave it running. In terminal B, run the following commands from the same directory.

```sh
pnpm deploy:seed
pnpm dev
```

Open [the development dashboard](http://127.0.0.1:5173). Run `pnpm deploy:seed` exactly once per fresh chain. To restart the UI and API on that chain, run only `pnpm dev`. For API-only work use `pnpm dev:api` instead. The [SDK example](docs/sdk.md) reads this deployment.

To start over, stop the dashboard and the chain. Run `pnpm reset:demo --yes` only if you intend to remove the developer manifests. It archives the closed SQLite database. Start again in terminal A. The disposable demo needs no reset.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Missing Forge, Cast, or Anvil | Check `pnpm check:env`. The scripts also look in `~/.foundry/bin`. |
| Dependency checkout mismatch | Inspect the local checkout against [the pinned revisions](contracts/dependencies.json). Preserve any edits before replacing a checkout. |
| A deployment exists or may be incomplete | If the original chain is live and `deployment.json` is valid, start `pnpm dev`. If only `deployment-pending.json` exists, inspect the interrupted run before resetting. |
| Dashboard rejects a request | Open the exact `127.0.0.1` URL printed by the server. A static build has no development bridge. |
| API returns `503` | Check `/api/indexer/status`. Allow two more blocks after a write. Follow [recovery instructions](docs/api.md) for `reset_required`. |
| Port already occupied | Check the mode table above. Stop only a process you recognize. Never point the lab at an arbitrary RPC server. |

## License

Copyright © 2026 **OnChain Atelier**.

OnChain Atelier develops and maintains Token Lifecycle Lab. The original software and accompanying documentation are available under the [MIT License](LICENSE). You may use, modify and distribute the software commercially. Include the copyright and permission notices in all copies or substantial portions of the software.

The license does not grant trademark rights in the OnChain Atelier name or logo. Third-party components retain their own licenses. See [third-party notices](THIRD_PARTY_NOTICES.md).

Workspace packages use `private: true` to prevent accidental npm publication.
