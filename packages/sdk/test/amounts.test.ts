import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UINT256_MAX, formatTokenAmount, parseTokenAmount } from '../src/amounts.ts';

test('parses exact decimal amounts and smallest token unit', () => {
  assert.equal(parseTokenAmount('150.000001'), 150_000_001n);
  assert.equal(parseTokenAmount('0.000001'), 1n);
  assert.equal(parseTokenAmount('0'), 0n);
  assert.equal(parseTokenAmount('1000'), 1_000_000_000n);
});

test('round-trips beyond Number.MAX_SAFE_INTEGER and uint256 maximum', () => {
  for (const value of [0n, 1n, 9007199254740993n, UINT256_MAX]) {
    assert.equal(parseTokenAmount(formatTokenAmount(value)), value);
  }
});

test('rejects malformed, negative, exponent, grouped and overprecision input', () => {
  for (const input of ['', '-1', '+1', '1e6', '1,000', '.1', '1.', '01', ' 1', '1\n', '0.0000001', 'NaN']) {
    assert.throws(() => parseTokenAmount(input), input);
  }
});

test('rejects uint256 overflow and invalid base units', () => {
  assert.throws(() => parseTokenAmount((UINT256_MAX + 1n).toString(), 0));
  assert.throws(() => formatTokenAmount(-1n));
  assert.throws(() => formatTokenAmount(UINT256_MAX + 1n));
});

test('formats without trailing zeros, with configurable precision', () => {
  assert.equal(formatTokenAmount(100_125_000n), '100.125');
  assert.equal(formatTokenAmount(100n, 0), '100');
  assert.equal(parseTokenAmount('1.000000000000000001', 18), 1_000_000_000_000_000_001n);
  assert.throws(() => parseTokenAmount('1', -1));
  assert.throws(() => parseTokenAmount('1', 78));
});
