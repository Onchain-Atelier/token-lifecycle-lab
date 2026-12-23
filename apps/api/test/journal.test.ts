import assert from 'node:assert/strict';
import { test } from 'node:test';
import { zeroAddress, zeroHash, toHex } from 'viem';
import { ordered, replay, type Event } from '../src/journal.ts';

const alice = toHex(1, { size: 20 });
const bob = toHex(2, { size: 20 });
const big = 900719925474099300000n;
function transfer(logIndex: number, from: string, to: string, value: bigint): Event {
  return {
    blockNumber: 1,
    blockHash: zeroHash,
    transactionHash: zeroHash,
    transactionIndex: 0,
    logIndex,
    type: 'Transfer',
    args: { from, to, value: String(value) },
  };
}
const mint = transfer(0, zeroAddress, alice, big);
test('same transaction: order, duplicates, exact units, self-transfer and burn', () => {
  const rows = ordered([
    transfer(3, bob, zeroAddress, 1n),
    mint,
    transfer(2, alice, bob, 2n),
    transfer(1, alice, alice, big),
    mint,
  ]);
  assert.equal(rows.length, 4);
  const view = replay(rows);
  assert.equal(view.minted, big);
  assert.equal(view.burned, 1n);
  assert.equal(view.balances.get(alice), big - 2n);
  assert.equal(view.balances.get(bob), 1n);
  assert.equal(view.supply, big - 1n);
});
test('conflicting duplicates and negative balances are refused', () => {
  assert.throws(() => ordered([mint, { ...mint, type: 'Approval' }]), /Conflicting/);
  assert.throws(() => replay([transfer(0, alice, bob, 1n)]), /Negative/);
});
