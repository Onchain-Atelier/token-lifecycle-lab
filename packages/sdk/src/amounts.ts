/** Exact ERC-20 amount conversion. No binary floating-point arithmetic. */
export const UINT256_MAX = (1n << 256n) - 1n;
export const TOKEN_DECIMALS = 6;

function validateDecimals(decimals: number): void {
  if (!Number.isSafeInteger(decimals) || decimals < 0 || decimals > 77) {
    throw new RangeError('Decimals must be an integer between 0 and 77.');
  }
}

export function parseTokenAmount(input: string, decimals = TOKEN_DECIMALS): bigint {
  validateDecimals(decimals);
  // Bound input size before converting untrusted text into a bigint.
  if (typeof input !== 'string' || input.length === 0 || input.length > 156 || !/^(0|[1-9]\d*)(\.\d+)?$/.test(input)) {
    throw new TypeError('Use a non-negative decimal string without separators or exponent notation.');
  }
  const [whole, fraction = ''] = input.split('.');
  if (fraction.length > decimals) throw new RangeError('Amount exceeds token precision.');
  const value = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, '0') || '0');
  if (value > UINT256_MAX) throw new RangeError('Amount exceeds uint256.');
  return value;
}

export function formatTokenAmount(baseUnits: bigint, decimals = TOKEN_DECIMALS): string {
  validateDecimals(decimals);
  if (typeof baseUnits !== 'bigint' || baseUnits < 0n || baseUnits > UINT256_MAX) {
    throw new RangeError('Base units must be a uint256 bigint.');
  }
  const units = 10n ** BigInt(decimals);
  const whole = baseUnits / units;
  if (decimals === 0) return whole.toString();
  const fraction = (baseUnits % units).toString().padStart(decimals, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
