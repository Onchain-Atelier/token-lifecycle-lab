import { createRoot } from 'react-dom/client';
import { useLayoutEffect, useState } from 'react';
import { BrowserRouter, NavLink, Link, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  Moon,
  Sun,
  LayoutGrid,
  ArrowRightLeft,
  ShieldCheck,
  History,
  ChevronDown,
  Box,
  Activity,
  ArrowUpRight,
  Plus,
  Flame,
  Search,
  ArrowRight,
  RefreshCw,
  Check,
  Copy,
} from 'lucide-react';
import {
  amount,
  short,
  label,
  who,
  useRead,
  command,
  type State,
  type Status,
  type Token,
  type Holder,
  type Page,
  type Entry,
  type Person,
} from './data';
import { Actions } from './actions';
import '@fontsource-variable/inter';
import './style.css';

const browserDemo = import.meta.env.MODE === 'browser';
const queries = new QueryClient({
  defaultOptions: { queries: { refetchInterval: 3000, retry: false } },
});
const nav = [
  ['/', 'Overview', LayoutGrid],
  ['/lifecycle', 'Token Lifecycle', ArrowRightLeft],
  ['/policies', 'Policies & Roles', ShieldCheck],
  ['/events', 'Events & Audit', History],
] as const;
function Address({ value }: { value: string }) {
  const [copied, set] = useState(false);
  return (
    <button
      className="copy"
      title={value}
      aria-label={'Copy ' + value}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        set(true);
        setTimeout(() => set(false), 1400);
      }}
    >
      {short(value)} {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}
function ThemeToggle() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark');
  const name = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      className="theme"
      aria-label={name}
      title={name}
      onClick={() => {
        const next = dark ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem('atelier-theme', next);
        } catch {}
        setDark(!dark);
      }}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
function App() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const [actor, setActor] = useState('alice');
  const [busy, setBusy] = useState(false);
  const live = useQuery({ queryKey: ['live'], queryFn: () => command<State>('state') });
  const health = useRead<Status>('indexer/status');
  const token = useRead<Token>('token');
  const data = live.data,
    s = health.data,
    t = token.data;
  const person = data?.people.find((x) => x.name === actor);
  const ok =
    !live.isError &&
    !health.isError &&
    !token.isError &&
    s?.deploymentMatches &&
    s.status === 'synced';
  const page = nav.find(([url]) => url === pathname) ?? nav[0];
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <div className="wordmark">
            <img src="/onchain-atelier.png" alt="OnChain Atelier" />
          </div>
          <span>Token Lifecycle Lab</span>
        </div>
        <nav aria-label="Main">
          {nav.map(([url, name, Icon]) => (
            <NavLink
              onClick={(e) => {
                if (busy) e.preventDefault();
              }}
              aria-label={name}
              to={url}
              key={url}
            >
              <Icon size={18} />
              <span className="long">{name}</span>
              <span className="brief">
                {name.split(' ')[0] === 'Token' ? 'Lifecycle' : name.split(' ')[0]}
              </span>
            </NavLink>
          ))}
        </nav>
        <div className="foot">
          <div className="flex items-center gap-2">
            <Box size={17} /> {browserDemo ? 'Browser EVM' : 'Anvil'}{' '}
            <span className="ml-auto">31337</span>
          </div>
          <p>Contract · OADT</p>
          {data && <Address value={data.contract} />}
        </div>
      </aside>
      <div className="workspace">
        <header>
          <span className="tag">
            {browserDemo ? 'BROWSER DEMO · TEST TOKEN' : 'LOCAL LAB · TEST TOKEN'}
          </span>
          <div className="right">
            <div className="network">
              <span className={'dot ' + (ok ? '' : 'amber')}>
                {health.isError || live.isError ? 'Offline' : label(s?.status ?? 'connecting')}
              </span>
              <span className="chain">Chain 31337</span>
            </div>
            <ThemeToggle />
            <label className="actor">
              <span className="avatar">{actor[0].toUpperCase()}</span>
              <select
                disabled={busy}
                aria-label="Demo account"
                value={actor}
                onChange={(e) => setActor(e.target.value)}
              >
                {(data?.people.map((p) => p.name) ?? [actor]).map((n) => (
                  <option key={n} value={n}>
                    {label(n)}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
          </div>
        </header>
        <main>
          {browserDemo && (
            <div className="demo-strip">
              <div>
                <strong>Browser EVM</strong> · Test tokens only. Saved in this browser.
              </div>
              <div>
                <a href="/notices.txt" target="_blank" rel="noreferrer">
                  Licenses
                </a>{' '}
                ·{' '}
                <a
                  href="https://github.com/Onchain-Atelier/token-lifecycle-lab"
                  target="_blank"
                  rel="noreferrer"
                >
                  Source ↗
                </a>
                <button
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !confirm('Reset this browser demo? All local transactions will be cleared.')
                    )
                      return;
                    setBusy(true);
                    try {
                      await (await import('./demo/runtime')).dispatch('/reset');
                      location.replace('/');
                    } catch {
                      alert('Unable to reset. Allow site storage and try again.');
                      setBusy(false);
                    }
                  }}
                >
                  Reset demo
                </button>
              </div>
            </div>
          )}
          <div className="title">
            <div>
              <h1>{page[1]}</h1>
              <p>
                {
                  [
                    'OnChain Atelier Demo Token · OADT',
                    'Issue, transfer or destroy test tokens.',
                    'Manage access and contract permissions.',
                    'Explore confirmed contract activity.',
                  ][nav.indexOf(page)]
                }
              </p>
            </div>
            {page === nav[0] ? (
              <Link className="primary" to="/lifecycle">
                <ArrowRightLeft size={16} /> New transaction
              </Link>
            ) : (
              <button className="secondary" onClick={() => queries.invalidateQueries()}>
                <RefreshCw size={15} /> Refresh
              </button>
            )}
          </div>
          {!ok && (
            <div role="status" className="notice">
              {s?.error ||
                health.error?.message ||
                live.error?.message ||
                token.error?.message ||
                'Waiting for a verified snapshot…'}{' '}
              <button onClick={() => queries.invalidateQueries()}>Retry</button>
            </div>
          )}
          {data && person && t && s ? (
            <>
              {page === nav[0] ? (
                <Overview live={data} t={t} status={s} />
              ) : page === nav[3] ? (
                <Events people={data.people} />
              ) : (
                <Actions
                  key={pathname + actor + data.contract}
                  person={person}
                  live={data}
                  policy={page === nav[2]}
                  ready={!!ok}
                  busy={busy}
                  setBusy={setBusy}
                />
              )}
              <footer>
                <Activity size={15} /> Live #{data.blockNumber} · Indexed #{s.indexedHead} · Head #
                {s.chainHead} · Lag {s.lag}{' '}
                <span>{browserDemo ? 'Local finality' : '2 subsequent blocks'}</span>
              </footer>
            </>
          ) : (
            <div aria-label="Loading dashboard" role="status" className="skeleton animate-pulse" />
          )}
        </main>
      </div>
    </div>
  );
}

function Overview({ live, t, status }: { live: State; t: Token; status: Status }) {
  const [q, set] = useState('');
  const holders = useRead<Page<Holder>>('holders?limit=100');
  const rows = [...(holders.data?.items ?? [])].sort((a, b) =>
    BigInt(a.balanceBaseUnits) > BigInt(b.balanceBaseUnits)
      ? -1
      : BigInt(a.balanceBaseUnits) < BigInt(b.balanceBaseUnits)
        ? 1
        : 0,
  );
  const total = rows.reduce((sum, h) => sum + BigInt(h.balanceBaseUnits), 0n);
  const visible = rows.filter((h) =>
    (h.address + ' ' + who(live.people, h.address)?.name).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <div className="summary">
        <section className="hero">
          <svg viewBox="0 0 500 210" preserveAspectRatio="none" aria-hidden="true">
            {Array.from({ length: 34 }, (_, i) => (
              <path
                key={i}
                d={
                  'M 0 ' +
                  (200 + i * 3) +
                  ' C 195 ' +
                  (230 - i * 4) +
                  ' 265 ' +
                  (238 + i * 6) +
                  ' 390 ' +
                  (65 + i * 3) +
                  ' S 565 ' +
                  (30 + i * 7) +
                  ' 600 10'
                }
              />
            ))}
          </svg>
          <div>Live supply</div>
          <strong>
            {amount(live.totalSupply)} <small>OADT</small>
          </strong>
          <div className="heroBottom">
            <Check size={15} />
            {amount(t.totalSupplyBaseUnits)} confirmed <span>#{t.snapshot.blockNumber}</span>
          </div>
        </section>
        {(
          [
            ['Total minted', Plus, t.mintedBaseUnits, 'mint'],
            ['Total burned', Flame, t.burnedBaseUnits, 'burn'],
          ] as const
        ).map(([name, Icon, value, style]) => (
          <section key={name} className="metric">
            <div className={'tile ' + style}>
              <Icon size={20} />
            </div>
            <p>{name}</p>
            <strong>
              {amount(value)} <small>OADT</small>
            </strong>
          </section>
        ))}
      </div>
      <div className="sync">
        <Activity size={16} />
        Indexer{' '}
        <b className={status.status === 'synced' ? '' : 'warning'}>{label(status.status)}</b>
        <span>Block #{t.snapshot.blockNumber}</span>
        <Address value={t.snapshot.blockHash} />
      </div>
      <div className="overview">
        <section>
          <div className="bar">
            <h2>
              Holders{' '}
              <i>
                {rows.length}
                {holders.data?.nextCursor ? '+' : ''}
              </i>
            </h2>
            <label className="search">
              <Search size={16} />
              <input
                aria-label="Find holder"
                placeholder="Find holder"
                value={q}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          </div>
          <div className="split">
            {rows.map((h, i) => (
              <div
                key={h.address}
                style={{
                  flexGrow: Number((BigInt(h.balanceBaseUnits) * 1000000n) / (total || 1n)),
                  background: ['#8554df', '#ba9af6', '#9173c8', '#6841c1'][i % 4],
                }}
              />
            ))}
          </div>
          <div className="legend">
            <span>Account</span>
            <span>Balance · OADT</span>
          </div>
          {visible.map((h) => {
            const name = who(live.people, h.address)?.name;
            return (
              <div className="row" key={h.address}>
                <span className={'avatar ' + (rows.indexOf(h) % 2 ? 'lilac' : '')}>
                  {name?.[0].toUpperCase() ?? '?'}
                </span>
                <div>
                  <b>{name ? label(name) : 'Holder'}</b>
                  <Address value={h.address} />
                </div>
                <div className="ml-auto holding">
                  <b>{amount(h.balanceBaseUnits)}</b>
                  <p>
                    {total > 0n && !holders.data?.nextCursor
                      ? Number((BigInt(h.balanceBaseUnits) * 10000n + total / 2n) / total) / 100 +
                        '%'
                      : '–'}
                  </p>
                </div>
              </div>
            );
          })}
          {holders.isError && (
            <p role="alert" className="empty">
              Holder data unavailable. <button onClick={() => holders.refetch()}>Retry</button>
            </p>
          )}
          {!holders.isError && !visible.length && (
            <p className="empty">{holders.isLoading ? 'Loading…' : 'No matching holders'}</p>
          )}
        </section>
        <section>
          <div className="bar">
            <h2>Recent activity</h2>
            <Link to="/events">
              View all <ArrowUpRight size={15} />
            </Link>
          </div>
          <Events people={live.people} compact />
        </section>
      </div>
    </>
  );
}
function Events({ people, compact = false }: { people: Person[]; compact?: boolean }) {
  const [type, setType] = useState(''),
    [address, setAddress] = useState(''),
    [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const tx = new URLSearchParams(useLocation().search).get('tx');
  const params = new URLSearchParams({ limit: compact ? '5' : '15' });
  if (tx && !compact) params.set('tx', tx);
  if (cursor) params.set('cursor', cursor);
  if (type) params.set('type', type);
  if (address) params.set('address', address);
  const query = useRead<Page<Entry>>('events?' + params);
  const data = query.data;
  const name = (a: unknown) =>
    typeof a === 'string' ? label(who(people, a)?.name ?? short(a)) : '';
  const content = (
    <>
      {tx && !compact && (
        <Link className="tx" to="/events">
          Transaction {short(tx)} · Clear ×
        </Link>
      )}
      {!compact && (
        <div className="filters">
          <select
            aria-label="Event type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setCursors([]);
            }}
          >
            <option value="">All events</option>
            {[
              'Mint',
              'Transfer',
              'Burn',
              'AllowlistUpdated',
              'Paused',
              'Unpaused',
              'RoleGranted',
              'RoleRevoked',
              'RoleAdminChanged',
              'Approval',
            ].map((x) => (
              <option key={x} value={x}>
                {label(x)}
              </option>
            ))}
          </select>
          <input
            list="people"
            aria-label="Address filter"
            placeholder="Filter by address"
            value={address}
            onChange={(e) => {
              setAddress(e.target.value.trim());
              setCursors([]);
            }}
          />
          <datalist id="people">
            {people.map((x) => (
              <option key={x.name} value={x.address}>
                {label(x.name)}
              </option>
            ))}
          </datalist>
          <button
            className="secondary"
            onClick={() => {
              setCursors([]);
              setAddress('');
              setType('');
            }}
          >
            Reset
          </button>
        </div>
      )}
      {query.error ? (
        <p role="alert" className="empty">
          {query.error.message} <button onClick={() => query.refetch()}>Retry</button>
        </p>
      ) : !data?.items.length ? (
        <p className="empty">{query.isLoading ? 'Loading…' : 'No confirmed activity'}</p>
      ) : (
        data.items.map((e) => {
          const a = e.args,
            kind = e.kind;
          const Icon =
            kind === 'Mint'
              ? Plus
              : kind === 'Burn'
                ? Flame
                : kind === 'Transfer'
                  ? ArrowRight
                  : ShieldCheck;
          const detail =
            kind === 'Mint'
              ? name(a.to)
              : kind === 'Burn'
                ? name(a.from)
                : kind === 'Transfer'
                  ? name(a.from) + ' → ' + name(a.to)
                  : name(a.account ?? a.owner);
          return (
            <details key={e.blockHash + e.logIndex}>
              <summary>
                <span className={'tile ' + kind.toLowerCase()}>
                  <Icon size={17} />
                </span>
                <div>
                  <b>{label(kind)}</b>
                  <p>{detail}</p>
                </div>
                <div className="ml-auto text-right">
                  {typeof a.value === 'string' && (
                    <b>
                      {kind === 'Mint' ? '+' : kind === 'Burn' ? '−' : ''}
                      {amount(a.value)} OADT
                    </b>
                  )}
                  <p>#{e.blockNumber}</p>
                </div>
                <ChevronDown size={14} />
              </summary>
              <dl>
                {Object.entries({
                  'Time (UTC)': new Date(e.timestamp * 1000).toLocaleString('en-US', {
                    timeZone: 'UTC',
                    dateStyle: 'medium',
                    timeStyle: 'medium',
                  }),
                  Transaction: e.transactionHash,
                  Block: e.blockHash,
                  Contract: e.contractAddress,
                  'Transaction index': e.transactionIndex,
                  'Log index': e.logIndex,
                  Event: e.type,
                  ...e.args,
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{String(v)}</dd>
                  </div>
                ))}
              </dl>
            </details>
          );
        })
      )}
      {!compact && (
        <div className="bar end">
          <button
            className="secondary"
            disabled={!cursor}
            onClick={() => setCursors(cursors.slice(0, -1))}
          >
            Previous
          </button>
          <span>
            Page {cursors.length + 1} · #{data?.snapshot.blockNumber}
          </span>
          <button
            className="secondary"
            disabled={!data?.nextCursor}
            onClick={() => setCursors([...cursors, data!.nextCursor!])}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
  return compact ? content : <section>{content}</section>;
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queries}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
