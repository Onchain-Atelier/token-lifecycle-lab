# Browser EVM deployment

The static build serves the React dashboard and a separate EthereumJS bundle. It needs no RPC endpoint, server, database credentials or wallet. The local development build still uses Anvil.

## Cloudflare Pages

1. From the workspace root, run `pnpm install --frozen-lockfile` and `pnpm test:demo` with Chrome installed. To build without running Chrome, use `pnpm build:demo`.
2. Create a Pages Direct Upload project and upload only the contents of `apps/web/dist-demo/`. Keep the generated headers, license files and assets together. For Git integration, use the repository root, the Node version in [.node-version](../.node-version), the pinned pnpm release, the same build command and that output directory.
3. Open the HTTPS deployment in a fresh browser profile. Check for Browser EVM, 1,250 OADT and two funded holders. Transfer one unit from Alice to Bob, reload /events, then reset and check the initial balances. Verify that /notices.txt and /dependencies.txt load.

## State and limits

A fresh browser profile generates a random demo seed. Each signed transaction creates a local block. The review step executes against a checkpoint and rolls back. The app checks the deployed runtime hash and compares each account balance and total supply with ERC-20 event replay before saving a transaction.

The origin stores a versioned seed and up to 100 submitted calls in IndexedDB. Same-origin tabs share storage. A stale write fails and requires a reload. Reset affects that origin in the current profile. Clearing site data also clears the demo. Private browsing may discard state on exit.

To update the contract, run the [local setup](../README.md#quick-start), then regenerate the ABI and creation bytecode with `pnpm generate:abi`. A changed runtime hash starts a new journal. Run both test suites before deployment.

## Verify the public demo

Run the browser suite against the [live deployment](https://token-lifecycle-lab.pages.dev/) from the repository root. It uses disposable Chrome profiles. Transactions stay in those profiles.

```sh
LAB_PAGES_URL=https://token-lifecycle-lab.pages.dev node --test apps/web/demo.test.mjs
```

This site uses Direct Upload. A Git push does not publish a new deployment.
