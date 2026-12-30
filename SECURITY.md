# Security and data handling

Token Lifecycle Lab is a local research application. It has not been audited for custody, real funds, or production use. The static browser demo runs on the visitor’s device. Only the output of `pnpm build:demo` is intended for public hosting. The demo seed and transactions are readable and editable by anyone with access to that browser profile. Never use demo accounts for real assets.

## Trust boundary

- Run the lab on a trusted computer. Keep Anvil, Vite and Fastify on `127.0.0.1`. Do not forward the ports, use public tunnels, or supply real credentials.
- The selector chooses an unlocked test account. Any local process with access to Anvil can interact with those accounts. Observer is a UI restriction, not an authentication scheme.
- The demo uses randomly generated accounts. Do not add a mnemonic, live RPC URL, private key, or customer data. The SDK verifies deployment identity and the contract enforces permissions.
- Keep `runtime/`, SQLite files, build artifacts, local logs and workspace settings containing personal paths out of version control. Review screenshots before sharing them.

## When a check fails

Stop writes on identity or reconciliation errors. Save the error text, mode, observed block and hash, and tool versions. Inspect the deployment before retrying. If submission timed out, check the returned hash before preparing a new operation. See [recovery](docs/api.md).

## Reporting

Send a minimal reproduction privately to the repository owner through an established private channel. If the repository enables private vulnerability reporting, use its Security tab. Include the affected revision, expected behavior, observed behavior, and sanitized local test evidence. Do not post credentials, account secrets, or sensitive reproduction details in a public issue.
