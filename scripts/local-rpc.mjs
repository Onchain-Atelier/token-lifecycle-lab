import { createConnection } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';

export const RPC_URL = 'http://127.0.0.1:' + (process.env.LAB_TEST_RUNTIME ? (process.env.LAB_PROFILE === 'demo' ? 18545 : 28545) : 8545);
export const CHAIN_ID = 31337;
export const ACTORS = ['admin', 'issuer', 'policyManager', 'alice', 'bob', 'carol', 'observer'];
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const HASH = /^0x[0-9a-f]{64}$/i;
let nextId = 1;

export function normalizeAddress(value) {
  if (typeof value !== 'string' || !ADDRESS.test(value) || /^0x0{40}$/i.test(value)) throw new Error('Invalid non-zero account address.');
  return value.toLowerCase();
}

export function selectActors(accounts) {
  if (!Array.isArray(accounts) || accounts.length < ACTORS.length) throw new Error('The local lab requires at least seven development accounts.');
  const selected = accounts.slice(0, ACTORS.length).map(normalizeAddress);
  if (new Set(selected).size !== ACTORS.length) throw new Error('Development accounts must be distinct.');
  return Object.fromEntries(ACTORS.map((actor, index) => [actor, selected[index]]));
}

export function validateIdentity(clientVersion, chainId, genesis, accounts) {
  if (typeof clientVersion !== 'string' || !/^anvil(?:\/|\s|$)/i.test(clientVersion) || typeof chainId !== 'string' || !/^0x[0-9a-f]+$/i.test(chainId) || BigInt(chainId) !== BigInt(CHAIN_ID)) {
    throw new Error('Refusing: the endpoint is not the expected local Anvil chain 31337.');
  }
  if (typeof genesis?.hash !== 'string' || !HASH.test(genesis.hash)) throw new Error('Cannot verify genesis block.');
  return { chainId: CHAIN_ID, genesisHash: genesis.hash.toLowerCase(), accounts: selectActors(accounts) };
}

export function sameIdentity(left, right) {
  return left?.chainId === right?.chainId && left?.genesisHash === right?.genesisHash && !!left?.accounts && !!right?.accounts && ACTORS.every((actor) => left.accounts[actor] === right.accounts[actor]);
}

export async function rpc(method, params = []) {
  const id = nextId++;
  const response = await fetch(RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`RPC ${method}: HTTP ${response.status}`);
  const body = await response.json();
  if (body.id !== id || body.error || !('result' in body)) throw new Error(`RPC ${method}: ${body.error?.message ?? 'invalid response'}`);
  return body.result;
}

export async function readIdentity() {
  const [clientVersion, chainId, genesis, accounts] = await Promise.all([
    rpc('web3_clientVersion'), rpc('eth_chainId'), rpc('eth_getBlockByNumber', ['0x0', false]), rpc('eth_accounts'),
  ]);
  return validateIdentity(clientVersion, chainId, genesis, accounts);
}

export function isPortListening(port = Number(new URL(RPC_URL).port)) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); reject(new Error('Cannot confirm whether local RPC port is free.')); });
    socket.once('error', (error) => { socket.destroy(); if (error.code === 'ECONNREFUSED') resolve(false); else reject(error); });
  });
}

export async function waitForReceipt(hash, timeoutMs = 60_000) {
  if (typeof hash !== 'string' || !HASH.test(hash)) throw new Error('Invalid transaction hash.');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const receipt = await rpc('eth_getTransactionReceipt', [hash]);
    if (receipt) {
      if (receipt.transactionHash?.toLowerCase() !== hash.toLowerCase() || receipt.status !== '0x1') throw new Error(`Transaction failed or returned an invalid receipt: ${hash}`);
      return receipt;
    }
    await wait(500);
  }
  throw new Error(`Timed out waiting for ${hash}; do not automatically resubmit.`);
}
