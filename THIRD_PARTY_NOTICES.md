# Third-party notices

The [MIT License](LICENSE) applies to the original lab software and documentation. The following inventory describes direct components of the implementation. Upstream terms and notices remain with each component.

| Component | Version or reference | License and local source after setup |
| --- | --- | --- |
| OpenZeppelin Contracts | v5.4.0 | MIT · `contracts/lib/openzeppelin-contracts/LICENSE` |
| Forge Standard Library | v1.9.7 | MIT or Apache-2.0 · `contracts/lib/forge-std/LICENSE-MIT` and `LICENSE-APACHE` |
| Inter Variable | 6.0.1 | SIL Open Font License 1.1 · [font notice](docs/notices/Inter.txt) |
| Lucide React | 0.577.0 | ISC with Feather MIT portions · [icon notices](docs/notices/Lucide.txt) |
| React and React DOM | 19.3.1 | MIT · `apps/web/node_modules/react/LICENSE` and `react-dom/LICENSE` |
| React Router DOM | 7.18.8 | MIT · `apps/web/node_modules/react-router-dom` |
| TanStack React Query | 5.109.0 | MIT · `apps/web/node_modules/@tanstack/react-query` |
| viem | 2.58.16 | MIT · `packages/sdk/node_modules/viem` |
| EthereumJS VM, Block, Tx and Util | 10.2.0 | MPL-2.0 · [upstream source](https://github.com/ethereumjs/ethereumjs-monorepo) |
| EthereumJS Common | 10.2.0 | MIT · same upstream |
| idb-keyval | 6.3.0 | Apache-2.0 |
| Fastify | 5.12.10 | MIT · `apps/api/node_modules/fastify` |

The [lockfile](pnpm-lock.yaml) records exact JavaScript resolutions, including build and test tools. [Contract dependencies](contracts/dependencies.json) record upstream repositories and verified revisions. SQLite is provided by Node.js through `node:sqlite`.

To review the installed dependency tree, run `pnpm -r list --depth Infinity`. Before distributing a compiled build, review the actual bundled dependencies, transitive licenses and required notices. This inventory covers direct components and is not a complete bundle attribution report.
