import { createVM, buildBlock } from '@ethereumjs/vm';
import { createBlock } from '@ethereumjs/block';
import { createCustomCommon, Mainnet, Hardfork } from '@ethereumjs/common';
import { createLegacyTx } from '@ethereumjs/tx';
import { Account, createAddressFromPrivateKey, createContractAddress } from '@ethereumjs/util';
import {
  encodeFunctionData,
  encodeDeployData,
  decodeEventLog,
  decodeFunctionResult,
  keccak256,
  zeroHash,
  zeroAddress,
  toHex,
  hexToBytes,
  type Hex,
  type Address,
} from 'viem';
import { actors, type Actor } from '../../../../packages/sdk/src/manifest';
import { abi, runtimeHash } from '../../../../packages/sdk/src/contract';
import { parseTokenAmount } from '../../../../packages/sdk/src/amounts';
import { bytecode } from './creation';
import type { Role, Entry, State } from '../data';

export type Call = { actor: Actor; data: Hex; time: number };
type Input = {
  actor: Actor;
  target: Actor;
  action: string;
  amount: string;
  role: Role;
  enabled: boolean;
};
const roles = {
  admin: zeroHash,
  issuer: keccak256(toHex('ISSUER_ROLE')),
  policyManager: keccak256(toHex('POLICY_ROLE')),
};

export async function createChain(seed: string, start: number) {
  const common = createCustomCommon({ chainId: 31337 }, Mainnet, { hardfork: Hardfork.Cancun });
  const vm = await createVM({ common });
  const keys = actors.map((name) => hexToBytes(keccak256(toHex(seed + name))));
  const accounts = keys.map((k) => createAddressFromPrivateKey(k));
  const address = (a: Actor) => accounts[actors.indexOf(a)].toString() as Address;
  for (const a of accounts) await vm.stateManager.putAccount(a, new Account(0n, 10n ** 22n));
  const token = createContractAddress(accounts[0], 0n);
  const contract = token.toString() as Address;
  let parent = createBlock(
    { header: { timestamp: BigInt(start - 5), gasLimit: 30000000n, baseFeePerGas: 1n } },
    { common },
  );
  const entries: Entry[] = [];
  function prepare({ actor, target, action, amount, role, enabled }: Input): Call {
    if (!actors.includes(actor) || actor === 'observer' || !actors.includes(target))
      throw Error('Invalid demo account');
    const to = address(target);
    let data: Hex;
    switch (action) {
      case 'mint':
      case 'transfer':
        data = encodeFunctionData({
          abi,
          functionName: action,
          args: [to, parseTokenAmount(amount)],
        });
        break;
      case 'burn':
        data = encodeFunctionData({ abi, functionName: 'burn', args: [parseTokenAmount(amount)] });
        break;
      case 'pause':
        data = encodeFunctionData({ abi, functionName: enabled ? 'pause' : 'unpause' });
        break;
      case 'allow':
        data = encodeFunctionData({ abi, functionName: 'setAllowed', args: [to, enabled] });
        break;
      case 'role':
        data = encodeFunctionData({
          abi,
          functionName: enabled ? 'grantRole' : 'revokeRole',
          args: [roles[role], to],
        });
        break;
      default:
        throw Error('Unknown action');
    }
    return { actor, data, time: Math.floor(Date.now() / 1000) };
  }

  async function execute({ actor, data, time }: Call, preview = false) {
    const index = actors.indexOf(actor);
    const nonce = (await vm.stateManager.getAccount(accounts[index]))!.nonce;
    const tx = createLegacyTx(
      {
        nonce,
        gasLimit: 6000000n,
        gasPrice: 1000000000n,
        to: parent.header.number === 0n ? undefined : token,
        data: hexToBytes(data),
      },
      { common },
    ).sign(keys[index]);
    const timestamp = Math.max(time, Number(parent.header.timestamp) + 1);
    const builder = await buildBlock(vm, {
      parentBlock: parent,
      headerData: { timestamp: BigInt(timestamp) },
      blockOpts: { putBlockIntoBlockchain: false },
    });
    const hash = toHex(tx.hash());
    try {
      const result = await builder.addTransaction(tx);
      if (result.execResult.exceptionError)
        throw Error('Contract rejected the transaction. Check permissions, policy and balance.');
      if (preview) {
        await builder.revert();
        return hash;
      }
      parent = (await builder.build()).block;
      for (const [logIndex, [, topics, bytes]] of (result.execResult.logs ?? []).entries()) {
        const event = decodeEventLog({
          abi,
          topics: topics.map((t) => toHex(t)) as [Hex, ...Hex[]],
          data: toHex(bytes),
        });
        const args = Object.fromEntries(
          Object.entries(event.args).map(([k, v]) => [k, typeof v === 'boolean' ? v : String(v)]),
        );
        const type = event.eventName;
        const kind =
          type !== 'Transfer'
            ? type
            : args.from === zeroAddress
              ? 'Mint'
              : args.to === zeroAddress
                ? 'Burn'
                : 'Transfer';
        entries.unshift({
          type,
          kind,
          args,
          transactionHash: hash,
          transactionIndex: 0,
          logIndex,
          contractAddress: contract,
          timestamp,
          blockNumber: String(parent.header.number),
          blockHash: toHex(parent.hash()),
        });
      }
      return hash;
    } catch (e) {
      await builder.revert();
      throw e;
    }
  }

  async function read(
    data: Hex,
    name: 'balanceOf' | 'totalSupply' | 'isAllowed' | 'paused' | 'hasRole',
  ) {
    const result = await vm.evm.runCall({ to: token, isStatic: true, data: hexToBytes(data) });
    if (result.execResult.exceptionError) throw Error('Contract read failed');
    return decodeFunctionResult({
      abi,
      functionName: name,
      data: toHex(result.execResult.returnValue),
    });
  }
  async function snapshot() {
    await vm.stateManager.checkpoint();
    try {
      return await inspect();
    } finally {
      await vm.stateManager.revert();
    }
  }
  async function inspect() {
    const people: State['people'] = [];
    const balances = new Map<string, bigint>();
    let minted = 0n,
      burned = 0n;
    for (const { type, args } of entries) {
      if (type !== 'Transfer') continue;
      const n = BigInt(String(args.value));
      const from = String(args.from).toLowerCase(),
        to = String(args.to).toLowerCase();
      if (from === zeroAddress) minted += n;
      else balances.set(from, (balances.get(from) ?? 0n) - n);
      if (to === zeroAddress) burned += n;
      else balances.set(to, (balances.get(to) ?? 0n) + n);
    }
    for (const name of actors) {
      const a = address(name);
      const balance = String(
        await read(encodeFunctionData({ abi, functionName: 'balanceOf', args: [a] }), 'balanceOf'),
      );
      if (BigInt(balance) !== (balances.get(a) ?? 0n)) throw Error('Holder reconciliation failed');
      const allowed = Boolean(
        await read(encodeFunctionData({ abi, functionName: 'isAllowed', args: [a] }), 'isAllowed'),
      );
      const has = async (r: Role) =>
        Boolean(
          await read(
            encodeFunctionData({ abi, functionName: 'hasRole', args: [roles[r], a] }),
            'hasRole',
          ),
        );
      people.push({
        name,
        address: a,
        balance,
        allowed,
        roles: {
          admin: await has('admin'),
          issuer: await has('issuer'),
          policyManager: await has('policyManager'),
        },
      });
    }
    const paused = Boolean(
      await read(encodeFunctionData({ abi, functionName: 'paused' }), 'paused'),
    );
    const totalSupply = String(
      await read(encodeFunctionData({ abi, functionName: 'totalSupply' }), 'totalSupply'),
    );
    if (BigInt(totalSupply) !== minted - burned) throw Error('Supply reconciliation failed');
    const blockNumber = String(parent.header.number);
    return {
      state: { people, contract, totalSupply, paused, blockNumber },
      snapshot: { blockNumber, blockHash: toHex(parent.hash()) },
      mintedBaseUnits: String(minted),
      burnedBaseUnits: String(burned),
      totalSupplyBaseUnits: totalSupply,
    };
  }

  await execute({
    actor: 'admin',
    time: start - 4,
    data: encodeDeployData({
      abi,
      bytecode,
      args: [address('admin'), address('issuer'), address('policyManager')],
    }),
  });
  if (keccak256(await vm.stateManager.getCode(token)) !== runtimeHash)
    throw Error('Unexpected token bytecode');
  for (const [i, name] of (['alice', 'bob'] as const).entries()) {
    await execute({
      actor: 'policyManager',
      time: start - 3 + i * 2,
      data: encodeFunctionData({ abi, functionName: 'setAllowed', args: [address(name), true] }),
    });
    await execute({
      actor: 'issuer',
      time: start - 2 + i * 2,
      data: encodeFunctionData({
        abi,
        functionName: 'mint',
        args: [address(name), i ? 250000000n : 1000000000n],
      }),
    });
  }
  return { prepare, execute, snapshot, entries };
}
