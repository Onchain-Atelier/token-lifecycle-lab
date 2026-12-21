import { CONTRACTS, foundry, main, run } from './tooling.mjs';

main(() => {
  if (!process.argv[2]) throw new Error('Specify a Forge subcommand.');
  run(foundry('forge'), process.argv.slice(2), { cwd: CONTRACTS });
});
