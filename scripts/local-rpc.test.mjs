import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTORS, normalizeAddress, sameIdentity, selectActors, validateIdentity } from './local-rpc.mjs';

const accounts = Array.from({ length: 7 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, '0')}`);
const genesis = { hash: `0x${'a'.repeat(64)}` };

test('selects seven unique, non-zero development actors', () => {
  assert.deepEqual(Object.keys(selectActors(accounts)), ACTORS);
  assert.equal(selectActors(accounts).carol, accounts[5]);
  assert.throws(() => selectActors(accounts.slice(0, 6)));
  assert.throws(() => selectActors([...accounts.slice(0, 6), accounts[0]]));
  assert.throws(() => normalizeAddress(`0x${'0'.repeat(40)}`));
});

test('rejects a chain other than local Anvil 31337 or missing genesis', () => {
  assert.equal(validateIdentity('anvil/v1.11.0', '0x7a69', genesis, accounts).chainId, 31337);
  assert.throws(() => validateIdentity('geth/v1.0', '0x7a69', genesis, accounts));
  assert.throws(() => validateIdentity('anvil/v1.11.0', '0x1', genesis, accounts));
  assert.throws(() => validateIdentity('anvil/v1.11.0', '0x7a69', null, accounts));
});

test('matches chain identity only when genesis, chain ID and every actor agree', () => {
  const identity = validateIdentity('anvil/v1.11.0', '0x7a69', genesis, accounts);
  assert.equal(sameIdentity(identity, structuredClone(identity)), true);
  assert.equal(sameIdentity(identity, { ...identity, genesisHash: `0x${'b'.repeat(64)}` }), false);
  assert.equal(sameIdentity(identity, { ...identity, accounts: { ...identity.accounts, bob: accounts[0] } }), false);
  assert.equal(sameIdentity(identity, { ...identity, chainId: 1 }), false);
});
