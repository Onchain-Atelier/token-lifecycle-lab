import {
  BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient,
  decodeEventLog, http, isAddressEqual, keccak256, zeroHash,
  type Address, type Hash, type Log, type ContractFunctionParameters,
} from 'viem';
import { foundry } from 'viem/chains';
import { abi, runtimeHash } from './contract.ts';
import { actors, loadDeployment, type Actor } from './manifest.ts';
import { parseTokenAmount } from './amounts.ts';

export function mapContractError(error: unknown) {
  const revert = error instanceof BaseError
    ? error.walk(e => e instanceof ContractFunctionRevertedError) : undefined;
  if (revert instanceof ContractFunctionRevertedError && revert.data) {
    return Object.assign(new Error(revert.data.errorName, { cause: error }), {
      name: 'TokenContractError', args: revert.data.args,
    });
  }
  return error instanceof Error ? error : new Error(String(error));
}

export function decodeTokenEvent(log: Log, address: Address) {
  if (!isAddressEqual(log.address, address)) throw Error('Unexpected event emitter');
  return decodeEventLog({ abi, topics: log.topics, data: log.data, strict: true });
}

type Role = 'admin' | 'issuer' | 'policyManager';
type Policy = { account: Address; allowed: boolean } | { paused: boolean };
type Call = ContractFunctionParameters<typeof abi, 'nonpayable'>;

export async function connectLab(input: unknown, port: 8545 | 18545 | 28545 = 8545) {
  const d = loadDeployment(input);
  if (port !== 8545 && port !== 18545 && port !== 28545) throw Error('Invalid local port');
  const transport = http('http://127.0.0.1:' + port, {
    retryCount: 0, timeout: 5000, fetchOptions: { redirect: 'error' },
  });
  const chain = foundry;
  const client = createPublicClient({ chain, transport, cacheTime: 0, pollingInterval: 150 });
  const wallet = createWalletClient({ chain, transport });
  const address = d.contractAddress;
  const contract = { abi, address };

  async function verifyDeployment() {
    const [id, version, genesis, accounts, block, receipt, code] = await Promise.all([
      client.getChainId(), client.request({ method: 'web3_clientVersion' }),
      client.getBlock({ blockNumber: 0n }), wallet.getAddresses(),
      client.getBlock({ blockNumber: BigInt(d.deploymentBlock) }),
      client.getTransactionReceipt({ hash: d.deploymentTransactionHash }),
      client.getCode({ address }),
    ]);
    if (id !== d.chainId || !/^anvil(\/|\s|$)/i.test(version) || genesis.hash !== d.genesisHash ||
        actors.some((actor, i) => !accounts[i] || !isAddressEqual(accounts[i], d.accounts[actor])) ||
        block.hash !== d.deploymentBlockHash || receipt.blockHash !== block.hash ||
        receipt.status !== 'success' || !receipt.contractAddress ||
        !isAddressEqual(receipt.contractAddress, address) || !code || keccak256(code) !== runtimeHash) {
      throw Error('Local deployment mismatch');
    }
  }
  await verifyDeployment();
  const seeds = await Promise.all(d.seedTransactionHashes.map(hash =>
    client.getTransactionReceipt({ hash })));
  let previousBlock = BigInt(d.deploymentBlock);
  for (const [index, receipt] of seeds.entries()) {
    const sender = index < 2 ? d.accounts.policyManager : d.accounts.issuer;
    if (receipt.status !== 'success' || !receipt.to || !isAddressEqual(receipt.to, address) ||
        !isAddressEqual(receipt.from, sender) || receipt.blockNumber <= previousBlock) {
      throw Error('Seed receipt mismatch');
    }
    previousBlock = receipt.blockNumber;
  }
  const roles = {
    admin: zeroHash,
    issuer: await client.readContract({ ...contract, functionName: 'ISSUER_ROLE' }),
    policyManager: await client.readContract({ ...contract, functionName: 'POLICY_ROLE' }),
  };

  async function readTokenState() {
    const blockNumber = await client.getBlockNumber();
    const totalSupply = await client.readContract({ ...contract, blockNumber, functionName: 'totalSupply' });
    const paused = await client.readContract({ ...contract, blockNumber, functionName: 'paused' });
    return { ...d.token, blockNumber, totalSupply, paused };
  }
  const readBalanceAt = (account: Address, blockNumber?: bigint) =>
    client.readContract({ ...contract, blockNumber, functionName: 'balanceOf', args: [account] });
  const readPolicyAt = (account: Address, blockNumber?: bigint) =>
    client.readContract({ ...contract, blockNumber, functionName: 'isAllowed', args: [account] });
  async function readRolesAt(account: Address, blockNumber: bigint) {
    const has = (role: Role) => client.readContract({
      ...contract, blockNumber, functionName: 'hasRole', args: [roles[role], account],
    });
    const [admin, issuer, policyManager] = await Promise.all([has('admin'), has('issuer'), has('policyManager')]);
    return { admin, issuer, policyManager };
  }

  async function readLabState() {
    const state = await readTokenState();
    const people = await Promise.all(actors.map(async name => {
      const address = d.accounts[name];
      const [balance, allowed, roles] = await Promise.all([
        readBalanceAt(address, state.blockNumber),
        readPolicyAt(address, state.blockNumber),
        readRolesAt(address, state.blockNumber),
      ]);
      return { name, address, balance, allowed, roles };
    }));
    return { ...state, people, contract: address };
  }

  // Keep simulated requests private. Never accept arbitrary calldata from a caller.
  const pending = new WeakMap<object, () => Promise<Hash>>();
  async function prepare(actor: Actor, call: Call) {
    if (!actors.includes(actor)) throw Error('Unknown lab account');
    const account = d.accounts[actor];
    const simulate = () => client.simulateContract({ ...call, account, address, abi })
      .catch(error => { throw mapContractError(error); });
    await verifyDeployment();
    await simulate();
    const ticket = Object.freeze({ actor, functionName: call.functionName });
    pending.set(ticket, async () => {
      await verifyDeployment();
      await simulate();
      return wallet.writeContract({ ...call, account });
    });
    return ticket;
  }

  async function submitTransaction(ticket: Awaited<ReturnType<typeof prepare>>) {
    const send = pending.get(ticket);
    if (!send) throw Error('Invalid or consumed transaction');
    pending.delete(ticket);
    return send();
  }
  async function readReceipt(hash: Hash) {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 60000 });
    if (!receipt.to || !isAddressEqual(receipt.to, address) || receipt.status !== 'success' ||
        receipt.transactionHash !== hash) throw Error('Unexpected or failed transaction: ' + hash);
    const events = receipt.logs.filter(log => isAddressEqual(log.address, address))
      .map(log => ({ logIndex: log.logIndex, ...decodeTokenEvent(log, address) }));
    return { receipt, events };
  }
  return {
    readTokenState, readLabState, submitTransaction, readReceipt,
    readBalance: (account: Address) => readBalanceAt(account),
    readPolicy: (account: Address) => readPolicyAt(account),
    readRoles: async (account: Address) => readRolesAt(account, await client.getBlockNumber()),
    prepareMint: (actor: Actor, to: Address, amount: string) =>
      prepare(actor, { ...contract, functionName: 'mint', args: [to, parseTokenAmount(amount)] }),
    prepareTransfer: (actor: Actor, to: Address, amount: string) =>
      prepare(actor, { ...contract, functionName: 'transfer', args: [to, parseTokenAmount(amount)] }),
    prepareBurn: (actor: Actor, amount: string) =>
      prepare(actor, { ...contract, functionName: 'burn', args: [parseTokenAmount(amount)] }),
    preparePolicyChange: (actor: Actor, change: Policy) => 'paused' in change
      ? prepare(actor, { ...contract, functionName: change.paused ? 'pause' : 'unpause' })
      : prepare(actor, { ...contract, functionName: 'setAllowed', args: [change.account, change.allowed] }),
    prepareRoleChange: (actor: Actor, role: Role, account: Address, grant: boolean) =>
      prepare(actor, { ...contract, functionName: grant ? 'grantRole' : 'revokeRole', args: [roles[role], account] }),
  };
}
