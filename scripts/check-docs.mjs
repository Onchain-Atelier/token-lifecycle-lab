import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { ROOT } from './tooling.mjs';

const read = (file) => readFileSync(file, 'utf8');
const pkg = JSON.parse(read(join(ROOT, 'package.json')));
const markdown = ['.', 'docs'].flatMap((dir) =>
  readdirSync(join(ROOT, dir))
    .filter((name) => name.endsWith('.md') && !(dir === 'docs' && name.startsWith('day-')))
    .map((name) => join(ROOT, dir, name)),
);
const images = new Set();
let links = 0;
for (const file of markdown) {
  const body = read(file);
  const targets = [
    ...body.matchAll(/\]\(([^)\s]+)\)/g),
    ...body.matchAll(/\b(?:src|srcset)="([^"]+)"/g),
  ];
  for (const [, target] of targets) {
    if (/^https?:\/\//.test(target)) continue;
    const [path, anchor] = target.split('#');
    const local = path ? resolve(dirname(file), path) : file;
    if (relative(ROOT, local).startsWith('..') || !statSync(local).isFile())
      throw Error('Invalid repository link in ' + file + ' to ' + target);
    if (anchor) {
      const ids = [...read(local).matchAll(/^#+ (.+)$/gm)].map(([, heading]) =>
        heading
          .toLowerCase()
          .replace(/[^a-z0-9 -]/g, '')
          .replaceAll(' ', '-'),
      );
      if (!ids.includes(anchor)) throw Error('Missing heading for ' + target);
    }
    if (local.endsWith('.png')) {
      const bytes = readFileSync(local);
      if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
        throw Error('Invalid PNG ' + local);
      images.add(local);
    }
    links++;
  }
}
const intro = read(join(ROOT, 'README.md'));
for (const [, command] of intro.matchAll(/\bpnpm ([a-z][\w:-]*)/g)) {
  if (command !== 'install' && !Object.hasOwn(pkg.scripts, command))
    throw Error('Unknown README command: ' + command);
}
for (const version of [
  pkg.packageManager.split('@')[1],
  read(join(ROOT, '.node-version')).trim(),
]) {
  if (!intro.includes(version)) throw Error('Missing tool version ' + version);
}
console.log(
  'Verified ' +
    markdown.length +
    ' Markdown files, ' +
    links +
    ' local references, ' +
    images.size +
    ' images and README commands.',
);
