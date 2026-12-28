# Integrated verification

## Running the checks

After the root README setup, use local Google Chrome and run these commands from the workspace root. Run one suite at a time.

| Command | Coverage |
| --- | --- |
| `pnpm verify` | Web build, formatting, SDK, RPC, indexer, Forge, ABI, type checks and isolated integration tests |
| `pnpm test:e2e` | Four Chrome tests across the dashboard and token lifecycle scenarios |
| `pnpm verify:all` | Both suites in sequence |
| `LAB_CAPTURE=1 pnpm verify:all` | Also save screenshots under reports/dashboard and reports/day-05 |

| Profile | RPC | API | Web |
| --- | ---: | ---: | ---: |
| Developer chain | 8545 | 3001 | 5173 |
| Disposable demo | 18545 | 13001 | 15173 |
| Automated browser tests | 28545 | 23001 | 25173 |

Tests use fresh named development accounts, temporary SQLite files and an isolated Chrome profile. They refuse occupied test ports. The test server verifies the intended deployment at startup. No reset of the developer or demo runtime is required.

## Representative lifecycle

Amounts are OADT with six decimals. The integration test drives the browser. For each row it compares historical contract reads, balances computed independently from the SQLite event payloads, and API results at the same confirmed block hash. It also checks the final displayed balances, confirmed supply and transfer count.

| Step | Alice | Bob | Carol | Supply |
| --- | ---: | ---: | ---: | ---: |
| Seed | 1000 | 250 | 0 | 1250 |
| Mint 100.125 to Alice | 1100.125 | 250 | 0 | 1350.125 |
| Alice sends Bob 150.000001 | 950.124999 | 400.000001 | 0 | 1350.125 |
| Attempt to send Carol 10 before permission | 950.124999 | 400.000001 | 0 | 1350.125 |
| Allow Carol | 950.124999 | 400.000001 | 0 | 1350.125 |
| Alice sends Carol 10 | 940.124999 | 400.000001 | 10 | 1350.125 |
| Bob burns 25.000001 | 940.124999 | 375 | 10 | 1325.124999 |
| Pause and attempt transfer | 940.124999 | 375 | 10 | 1325.124999 |
| Resume | 940.124999 | 375 | 10 | 1325.124999 |

The browser blocks the first attempted transfer to Carol without submitting it. A separate negative test submits the same operation on the isolated chain with explicit gas. Its receipt must have failed status and no logs. No event may appear in the confirmed API for that hash.

## Confirmation and failure handling

- The live SDK reads balances, allowlist, pause and roles at the supply block. The dashboard distinguishes live, indexed and chain heights.
- The receipt link requires an indexed event matching transaction hash, block number and block hash. After a shallow fork, an orphaned receipt loses its link. The test verifies that a rolled-back transfer no longer affects balances.
- Double activation of a confirmation must produce one submission. Editing an amount invalidates review. Keyboard Tab and Enter, invalid decimal formats, insufficient funds, an empty list and recovery from an injected HTTP 503 are tested.
- A separate mint of 9,007,199,254.740993 OADT checks an exact 9,007,199,254,740,993 base units in the journal. The seeded total then displays 9,007,200,504.740993. This test uses a different deployment.
- The browser suite covers two themes and eight viewport widths. Its responsive checks use desktop Chrome emulation. The lifecycle includes a mobile-width transfer and a tablet-width burn. This is not physical-device certification.
- Forge varies delegated addresses, allowances and transfer amounts over 256 runs. Insufficient approval must revert with the expected allowance error and preserve balances.

See the [lifecycle tests](../apps/web/day05.test.mjs) and [dashboard tests](../apps/web/browser.test.mjs) for executable assertions.
