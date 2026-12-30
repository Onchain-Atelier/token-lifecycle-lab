import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';

export default defineConfig(({ mode }) => ({
  plugins: [
    tailwindcss(),
    mode === 'browser' && {
      name: 'demo-notices',
      generateBundle() {
        const read = (path: string) =>
          readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
        this.emitFile({
          type: 'asset',
          fileName: 'notices.txt',
          source: [
            read('LICENSE'),
            'Bundled dependencies and license texts: /dependencies.txt',
            'EthereumJS source for the unmodified MPL packages is available from https://github.com/ethereumjs/ethereumjs-monorepo and https://www.npmjs.com/org/ethereumjs at the versions listed in dependencies.txt.',
            'OpenZeppelin Contracts',
            read('docs/notices/OpenZeppelin.txt'),
            read('docs/notices/Inter.txt'),
            read('docs/notices/Lucide.txt'),
          ].join('\n\n'),
        });
        const theme = read('apps/web/index.html').match(/<script>([\s\S]*?)<\/script>/)?.[1];
        if (!theme) throw Error('Missing theme initialization');
        const digest = createHash('sha256').update(theme).digest('base64');
        this.emitFile({
          type: 'asset',
          fileName: '_headers',
          source: `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-${digest}'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'\n`,
        });
      },
    },
  ],
  build: { license: mode === 'browser' ? { fileName: 'dependencies.txt' } : false },
  esbuild: { jsx: 'automatic' },
}));
