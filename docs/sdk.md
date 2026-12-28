# OADT SDK and local deployment

## Run the SDK

After following the README deployment steps, run this read-only example from the repository root with the developer-managed chain on port 8545 still running. The disposable demo uses a separate temporary directory.

```sh
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs';
import { connectLab, formatTokenAmount, loadDeployment } from './packages/sdk/src/index.ts';

const deployment = loadDeployment(JSON.parse(readFileSync('runtime/deployment.json', 'utf8')));
const lab = await connectLab(deployment);
const { alice } = deployment.accounts;
console.log(await lab.readTokenState());
console.log('Alice', formatTokenAmount(await lab.readBalance(alice)), 'OADT');
console.log(await lab.readPolicy(alice), await lab.readRoles(alice));
JS
```

For a local transfer, use the following in the same scope. The sender is a named Anvil account. Amount input is a decimal string with up to six fractional digits. Balances and event values are bigint base units.

```ts
const ticket = await lab.prepareTransfer('alice', deployment.accounts.bob, '0.000001');
const hash = await lab.submitTransaction(ticket);
console.log(hash);
const { receipt, events } = await lab.readReceipt(hash);
console.log(receipt.blockNumber, events);
```

Use the same flow with these preparation methods.

| Method | Sample arguments |
| --- | --- |
| prepareMint | `'issuer', alice, '10'` |
| prepareBurn | `'alice', '1'` |
| preparePolicyChange | `'policyManager', { account: alice, allowed: true }` or `'policyManager', { paused: true }` |
| prepareRoleChange | `'admin', 'issuer', alice, true` to grant, `false` to revoke |

Retain the original ticket object until submission. After a timeout, look up the hash before considering a new submission. Simulation failures expose the Solidity error name in the message and decoded arguments on TokenContractError. A receipt confirms execution at a block. See [how the indexer handles forks](architecture.md#3-confirmed-history-and-rollback).
