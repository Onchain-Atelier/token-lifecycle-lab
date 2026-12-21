import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { CONTRACTS, foundry, main, run } from './tooling.mjs';

function verifyDependency(directory, dependency) {
  const git = (...args) => run('git', ['-C', directory, ...args], { capture: true });
  const head = git('rev-parse', 'HEAD');
  const expected = git('rev-parse', `refs/tags/${dependency.tag}^{commit}`);
  if (
    head !== expected ||
    head !== dependency.commit ||
    git('remote', 'get-url', 'origin') !== dependency.url ||
    git('status', '--porcelain') !== ''
  ) {
    throw new Error(
      `Dependency ${dependency.name} is not a clean checkout of ${dependency.tag}. Reconcile it manually; it will not be overwritten.`,
    );
  }
  console.log(`${dependency.name}: ${dependency.tag} (${head})`);
}

main(() => {
  run(foundry('forge'), ['--version']);
  const dependencies = JSON.parse(readFileSync(join(CONTRACTS, 'dependencies.json'), 'utf8'));
  const lib = join(CONTRACTS, 'lib');
  mkdirSync(lib, { recursive: true });
  for (const dependency of dependencies) {
    const directory = join(lib, dependency.name);
    if (!existsSync(directory)) {
      const temporary = mkdtempSync(join(lib, `.fetch-${dependency.name}-`));
      try {
        const checkout = join(temporary, 'checkout');
        run('git', [
          'clone',
          '--depth',
          '1',
          '--single-branch',
          '--branch',
          dependency.tag,
          dependency.url,
          checkout,
        ]);
        verifyDependency(checkout, dependency);
        renameSync(checkout, directory);
      } finally {
        rmSync(temporary, { recursive: true, force: true });
      }
    } else {
      verifyDependency(directory, dependency);
    }
  }
  run(foundry('forge'), ['build'], { cwd: CONTRACTS });
});
