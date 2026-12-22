import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeAddress, readIdentity, rpc, sameIdentity, waitForReceipt } from './local-rpc.mjs';
import { CONTRACTS, RUNTIME as demoRuntime, foundry, main, run } from './tooling.mjs';

const RUNTIME = process.env.LAB_TEST_RUNTIME || demoRuntime;
const cast = (...args) => run(foundry('cast'), args, { capture: true });
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const encode = (signature, ...args) => cast('calldata', signature, ...args);
const uint = (value) => `0x${value.toString(16)}`;

async function submit(identity, from, data, to) {
  if (!sameIdentity(identity, await readIdentity())) throw new Error('Local chain changed; stop instead of sending to another chain.');
  const transaction = { from, data, ...(to ? { to } : {}) };
  const estimate = BigInt(await rpc('eth_estimateGas', [transaction]));
  const hash = await rpc('eth_sendTransaction', [{ ...transaction, gas: uint(estimate + estimate / 5n + 10_000n) }]);
  return waitForReceipt(hash);
}

async function readUint(to, signature, ...args) {
  return BigInt(await rpc('eth_call', [{ to, data: encode(signature, ...args) }, 'latest']));
}

main(async () => {
  const sessionPath = join(RUNTIME, 'chain-session.json');
  const pendingPath = join(RUNTIME, 'deployment-pending.json');
  const deploymentPath = join(RUNTIME, 'deployment.json');
  if (!existsSync(sessionPath)) throw new Error('Start the lab with pnpm dev:chain first.');
  if (existsSync(deploymentPath) || existsSync(pendingPath)) throw new Error('A deployment exists or may be incomplete. Stop the chain and explicitly reset, rather than submitting duplicate transactions.');
  const identity = await readIdentity();
  if (!sameIdentity(identity, readJson(sessionPath))) throw new Error('Local chain session mismatch.');
  run(foundry('forge'), ['build'], { cwd: CONTRACTS });
  const artifact = readJson(join(CONTRACTS, 'out', 'LifecycleToken.sol', 'LifecycleToken.json'));
  const bytecode = artifact.bytecode?.object;
  if (typeof bytecode !== 'string' || !/^0x[0-9a-f]+$/i.test(bytecode) || !Array.isArray(artifact.abi)) throw new Error('Invalid or unlinked contract artifact.');
  const { admin, issuer, policyManager, alice, bob, carol } = identity.accounts;
  const constructorArgs = cast('abi-encode', 'constructor(address,address,address)', admin, issuer, policyManager);
  const data = `${bytecode}${constructorArgs.slice(2)}`;
  mkdirSync(RUNTIME, { recursive: true });
  writeFileSync(pendingPath, JSON.stringify({ identity, startedAt: new Date().toISOString() }, null, 2) + '\n', { flag: 'wx' });
  const deployment = await submit(identity, admin, data);
  const contractAddress = normalizeAddress(deployment.contractAddress);
  const code = await rpc('eth_getCode', [contractAddress, 'latest']);
  if (code === '0x') throw new Error('Deployed contract code is missing.');
  const seedReceipts = [];
  seedReceipts.push(await submit(identity, policyManager, encode('setAllowed(address,bool)', alice, 'true'), contractAddress));
  seedReceipts.push(await submit(identity, policyManager, encode('setAllowed(address,bool)', bob, 'true'), contractAddress));
  seedReceipts.push(await submit(identity, issuer, encode('mint(address,uint256)', alice, '1000000000'), contractAddress));
  seedReceipts.push(await submit(identity, issuer, encode('mint(address,uint256)', bob, '250000000'), contractAddress));
  const [decimals, supply, aliceBalance, bobBalance, carolBalance, aliceAllowed, bobAllowed, carolAllowed] = await Promise.all([
    readUint(contractAddress, 'decimals()'), readUint(contractAddress, 'totalSupply()'), readUint(contractAddress, 'balanceOf(address)', alice), readUint(contractAddress, 'balanceOf(address)', bob), readUint(contractAddress, 'balanceOf(address)', carol), readUint(contractAddress, 'isAllowed(address)', alice), readUint(contractAddress, 'isAllowed(address)', bob), readUint(contractAddress, 'isAllowed(address)', carol),
  ]);
  if (decimals !== 6n || supply !== 1250000000n || aliceBalance !== 1000000000n || bobBalance !== 250000000n || carolBalance !== 0n || aliceAllowed !== 1n || bobAllowed !== 1n || carolAllowed !== 0n || !sameIdentity(identity, await readIdentity())) throw new Error('Seed state does not match the lab specification.');
  const manifest = { ...identity, contractAddress, deploymentBlock: BigInt(deployment.blockNumber).toString(), deploymentBlockHash: deployment.blockHash, deploymentTransactionHash: deployment.transactionHash, seedTransactionHashes: seedReceipts.map((receipt) => receipt.transactionHash), token: { name: 'OnChain Atelier Demo Token', symbol: 'OADT', decimals: 6 }, initialSupplyBaseUnits: supply.toString() };
  const temporary = join(RUNTIME, '.deployment.tmp.json');
  writeFileSync(temporary, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  renameSync(temporary, deploymentPath);
  unlinkSync(pendingPath);
  console.log(`Deployed ${contractAddress}; seeded 1,250 OADT (${supply} base units).`);
  console.log('Verified Alice: 1,000 OADT; Bob: 250 OADT; Carol: 0 OADT (not allowlisted).');
  console.log(`Manifest: ${deploymentPath}`);
});
