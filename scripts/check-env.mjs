import { foundry, main, run } from './tooling.mjs';

main(() => {
  console.log(`Node: ${process.version} (${process.platform} ${process.arch})`);
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 24 || major >= 27) throw new Error('Use Node.js 24–26 for this development snapshot.');
  for (const [label, command] of [['pnpm', 'pnpm'], ['Git', 'git'], ['Forge', foundry('forge')], ['Anvil', foundry('anvil')], ['Cast', foundry('cast')]]) {
    console.log(`${label}: ${run(command, ['--version'], { capture: true }).split('\n')[0]}`);
  }
});
