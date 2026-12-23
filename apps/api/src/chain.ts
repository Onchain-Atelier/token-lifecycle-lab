import { createPublicClient, http, isAddressEqual, keccak256, type Address } from 'viem';
import {
  abi,
  decodeTokenEvent,
  runtimeHash,
  type Deployment,
} from '@onchain-atelier/token-lifecycle-sdk';
import type { Block, Event } from './journal.ts';

export function safe(value: number | bigint) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid block metadata');
  return n;
}

export function localChain(d: Deployment, port: 8545 | 18545 | 28545 = 8545) {
  const client = createPublicClient({
    cacheTime: 0,
    transport: http('http://127.0.0.1:' + port, {
      retryCount: 0,
      timeout: 4000,
      fetchOptions: { redirect: 'error' },
    }),
  });
  const address = d.contractAddress;
  async function block(height: number): Promise<Block> {
    const b = await client.getBlock({ blockNumber: BigInt(height) });
    if (b.number !== BigInt(height)) throw Error('Wrong block number');
    return { height, hash: b.hash, parent: b.parentHash, timestamp: safe(b.timestamp) };
  }
  async function identity() {
    const [id, genesis, code, version] = await Promise.all([
      client.getChainId(),
      block(0),
      client.getCode({ address }),
      client.request({ method: 'web3_clientVersion' }),
    ]);
    if (
      id !== d.chainId ||
      genesis.hash !== d.genesisHash ||
      !code ||
      keccak256(code) !== runtimeHash
    )
      return false;
    const receipt = await client.getTransactionReceipt({ hash: d.deploymentTransactionHash });
    return (
      receipt.status === 'success' &&
      receipt.blockHash === d.deploymentBlockHash &&
      !!receipt.contractAddress &&
      isAddressEqual(receipt.contractAddress, address) &&
      /^anvil(\/|\s|$)/i.test(version)
    );
  }
  async function logs(start: number, end: number): Promise<Event[]> {
    const raw = await client.getLogs({ address, fromBlock: BigInt(start), toBlock: BigInt(end) });
    return raw.map((log) => {
      if (log.removed || !isAddressEqual(address, log.address)) throw Error('Unexpected log');
      const { eventName, args } = decodeTokenEvent(log, address);
      const fields = Object.fromEntries(
        Object.entries(args).map(([key, value]) => [
          key,
          typeof value === 'boolean' ? value : String(value).toLowerCase(),
        ]),
      );
      return {
        blockNumber: safe(log.blockNumber),
        blockHash: log.blockHash,
        transactionHash: log.transactionHash,
        transactionIndex: safe(log.transactionIndex),
        logIndex: safe(log.logIndex),
        type: eventName,
        args: fields,
      };
    });
  }
  async function reconcile(height: number, supply: bigint, balances: Map<Address, bigint>) {
    const at = { address, abi, blockNumber: BigInt(height) };
    const total = await client.readContract({ ...at, functionName: 'totalSupply' });
    if (total !== supply) throw Error('Supply mismatch');
    const accounts = new Set([...Object.values(d.accounts), ...balances.keys()]);
    await Promise.all(
      [...accounts].map(async (account) => {
        const actual = await client.readContract({
          ...at,
          functionName: 'balanceOf',
          args: [account],
        });
        if (actual !== (balances.get(account.toLowerCase() as Address) ?? 0n))
          throw Error('Balance mismatch');
      }),
    );
  }
  return {
    block,
    logs,
    identity,
    reconcile,
    height: async () => safe(await client.getBlockNumber()),
  };
}
