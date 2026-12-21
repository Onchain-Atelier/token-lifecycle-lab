import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const CONTRACTS = join(ROOT, 'contracts');
export const RUNTIME = join(ROOT, 'runtime');

export function foundry(tool) {
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const executable = `${tool}${suffix}`;
  const local = join(homedir(), '.foundry', 'bin', executable);
  const probe = spawnSync(executable, ['--version'], { stdio: 'ignore' });
  return probe.status === 0 ? executable : existsSync(local) ? local : executable;
}

export function run(command, args, options = {}) {
  const capture = options.capture === true;
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    env: process.env,
    shell: false,
  });
  if (result.error) throw new Error(`${command}: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${command} exited with ${result.status ?? result.signal}${capture && result.stderr ? `: ${result.stderr.trim()}` : ''}`);
  }
  return capture ? result.stdout.trim() : undefined;
}

export function main(task) {
  Promise.resolve().then(task).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
