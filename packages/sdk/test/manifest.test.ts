import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toHex } from 'viem';
import { loadDeployment, mapContractError, connectLab } from '../src/index.ts';
import { actors } from '../src/manifest.ts';

const address = (n: number) => toHex(n, { size: 20 });
const hash = (n: number) => toHex(n, { size: 32 });
const fixture = {
  chainId: 31337, genesisHash: hash(1), contractAddress: address(9),
  deploymentBlock: '1', deploymentBlockHash: hash(2), deploymentTransactionHash: hash(3),
  accounts: Object.fromEntries(actors.map((actor, i) => [actor, address(i + 1)])),
  seedTransactionHashes: [4, 5, 6, 7].map(hash),
  token: { name: 'OnChain Atelier Demo Token', symbol: 'OADT', decimals: 6 },
  initialSupplyBaseUnits: '1250000000',
};

test('deployment snapshot is independent of caller mutations', () => {
  const copy = structuredClone(fixture);
  const parsed = loadDeployment(copy);
  copy.accounts.alice = address(90);
  assert.deepEqual(parsed, fixture);
});

test('rejects malformed identities, quantities and token metadata before RPC', async () => {
  for (const patch of [
    { chainId: 1 }, { deploymentBlock: '1e3' }, { deploymentBlockHash: '0x' },
    { accounts: { ...fixture.accounts, bob: fixture.accounts.alice } },
    { contractAddress: address(0) }, { token: { ...fixture.token, decimals: 18 } },
    { seedTransactionHashes: [4, 4, 6, 7].map(hash) }, { initialSupplyBaseUnits: 1250000000 },
  ]) await assert.rejects(connectLab({ ...fixture, ...patch }), /Invalid OADT/);
});

test('non-contract errors keep their original diagnostic context', () => {
  const failure = new Error('RPC timeout');
  assert.equal(mapContractError(failure), failure);
});
