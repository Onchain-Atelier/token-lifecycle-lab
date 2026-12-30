import { useQuery } from '@tanstack/react-query';
import type { Actor } from '@onchain-atelier/token-lifecycle-sdk';
export type Role = 'admin' | 'issuer' | 'policyManager';
export type Person = {
  name: Actor;
  address: string;
  balance: string;
  allowed: boolean;
  roles: Record<Role, boolean>;
};
export type State = {
  people: Person[];
  paused: boolean;
  totalSupply: string;
  blockNumber: string;
  contract: string;
};
export type Status = {
  status: string;
  lag: number;
  chainHead: number;
  indexedHead: number;
  deploymentMatches: boolean;
  error?: string;
};
export type Snapshot = {
  snapshot: { blockNumber: string; blockHash: string };
  indexerStatus: string;
};
export type Token = Snapshot & {
  totalSupplyBaseUnits: string;
  mintedBaseUnits: string;
  burnedBaseUnits: string;
};
export type Holder = { address: string; balanceBaseUnits: string };
export type Entry = {
  type: string;
  kind: string;
  transactionHash: string;
  blockNumber: string;
  blockHash: string;
  transactionIndex: number;
  logIndex: number;
  timestamp: number;
  args: Record<string, string | boolean>;
  contractAddress: string;
};
export type Page<T> = Snapshot & { items: T[]; nextCursor: string | null };
export async function request<T>(path: string, body?: unknown): Promise<T> {
  if (import.meta.env.MODE === 'browser') {
    const { dispatch } = await import('./demo/runtime');
    return (await dispatch(path, body)) as T;
  }
  const res = await fetch(
    path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(65000),
        }
      : { signal: AbortSignal.timeout(10000) },
  );
  const json = await res.json();
  if (!res.ok) throw Error(json.error || json.status || 'Service unavailable');
  return json;
}
export const command = <T>(method: string, args: object = {}) =>
  request<T>('/lab', { method, ...args });
export function useRead<T>(path: string) {
  return useQuery({ queryKey: [path], queryFn: () => request<T>('/api/' + path) });
}
export function amount(value: string) {
  const digits = value.padStart(7, '0');
  const fraction = digits.slice(-6).replace(/0+$/, '');
  return BigInt(digits.slice(0, -6)).toLocaleString('en-US') + (fraction ? '.' + fraction : '');
}
export const short = (a: string) => a.slice(0, 6) + '…' + a.slice(-4);
export const label = (s: string) =>
  s
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
export const who = (people: Person[], address: string) =>
  people.find((p) => p.address.toLowerCase() === address.toLowerCase());
