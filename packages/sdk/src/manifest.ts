import { isAddress, isHash, zeroAddress, type Address, type Hash } from 'viem';

export const actors = ['admin', 'issuer', 'policyManager', 'alice', 'bob', 'carol', 'observer'] as const;
export type Actor = typeof actors[number];
export type Deployment = {
  chainId: 31337;
  genesisHash: Hash;
  accounts: Record<Actor, Address>;
  contractAddress: Address;
  deploymentBlock: string;
  deploymentBlockHash: Hash;
  deploymentTransactionHash: Hash;
  seedTransactionHashes: Hash[];
  token: { name: 'OnChain Atelier Demo Token'; symbol: 'OADT'; decimals: 6 };
  initialSupplyBaseUnits: '1250000000';
};

function address(value: unknown): value is Address {
  return typeof value === 'string' && isAddress(value) && value !== zeroAddress;
}

export function loadDeployment(input: unknown): Deployment {
  const d = structuredClone(input) as Deployment;
  const accounts = actors.map(actor => d?.accounts?.[actor]);
  if (d?.chainId !== 31337 || !address(d.contractAddress) ||
      !accounts.every(address) || new Set(accounts.map(a => a.toLowerCase())).size !== actors.length ||
      typeof d.deploymentBlock !== 'string' || !/^[1-9]\d*$/.test(d.deploymentBlock) ||
      !Array.isArray(d.seedTransactionHashes) || d.seedTransactionHashes.length !== 4 ||
      new Set(d.seedTransactionHashes).size !== 4 ||
      ![d.genesisHash, d.deploymentBlockHash, d.deploymentTransactionHash, ...d.seedTransactionHashes]
        .every(h => typeof h === 'string' && isHash(h)) ||
      d.token?.name !== 'OnChain Atelier Demo Token' || d.token.symbol !== 'OADT' ||
      d.token.decimals !== 6 || d.initialSupplyBaseUnits !== '1250000000') {
    throw Error('Invalid OADT deployment manifest');
  }
  return d;
}
