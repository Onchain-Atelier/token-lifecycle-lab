import { readFileSync, writeFileSync } from 'node:fs';
import { keccak256 } from 'viem';

const artifact = new URL('../../contracts/out/LifecycleToken.sol/LifecycleToken.json', import.meta.url);
const { abi, deployedBytecode } = JSON.parse(readFileSync(artifact, 'utf8'));
const target = new URL('./src/contract.ts', import.meta.url);
const source = [
  '// Generated from Forge by pnpm generate:abi.',
  'export const runtimeHash = "' + keccak256(deployedBytecode.object) + '";',
  'export const abi = ' + JSON.stringify(abi, null, 2) + ' as const;',
  '',
].join('\n');
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== source) throw Error('Contract changed. Run pnpm generate:abi.');
} else writeFileSync(target, source);
