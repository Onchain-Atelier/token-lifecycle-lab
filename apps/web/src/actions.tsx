import { useState, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowRight, Check, LockKeyhole } from 'lucide-react';
import {
  command,
  amount,
  label,
  short,
  request,
  type Page,
  type Entry,
  type Person,
  type State,
  type Role,
} from './data';
import { parseTokenAmount } from '../../../packages/sdk/src/amounts.ts';

type Props = {
  live: State;
  person: Person;
  policy: boolean;
  ready: boolean;
  busy: boolean;
  setBusy: (v: boolean) => void;
};
export function Actions({ live, person: p, policy, ready, busy, setBusy }: Props) {
  const client = useQueryClient();

  const [action, select] = useState(policy ? 'allow' : p.roles.issuer ? 'mint' : 'transfer');
  const [target, setTarget] = useState(p.name === 'alice' ? 'bob' : 'alice');
  const [role, setRole] = useState<Role>('issuer');
  const [value, setValue] = useState('');
  const [review, setReview] = useState<{ key: string; id: string }>();
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [hash, setHash] = useState('');
  const [block, setBlock] = useState('');
  const [blockHash, setBlockHash] = useState('');
  const audit = useQuery({
    queryKey: ['receipt-events', hash, blockHash],
    enabled: !!hash && !!block,
    queryFn: () => request<Page<Entry>>('/api/events?tx=' + hash),
    refetchInterval: 1500,
  });
  const indexed =
    ready &&
    !audit.isError &&
    audit.data?.indexerStatus === 'synced' &&
    audit.data.items.some(
      (e) => e.transactionHash === hash && e.blockHash === blockHash && e.blockNumber === block,
    );
  // A receipt poll can finish before the dashboard's next snapshot refresh.
  useEffect(() => {
    if (indexed) {
      for (const key of ['live', 'indexer/status', 'token']) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    }
  }, [indexed, client]);
  const missing =
    block && audit.data && BigInt(audit.data.snapshot.blockNumber) >= BigInt(block) && !indexed;
  const locked = useRef(false);
  const to = live.people.find((a) => a.name === target)!;
  const enabled =
    action === 'allow' ? !to.allowed : action === 'pause' ? !live.paused : !to.roles[role];
  const title =
    action === 'pause'
      ? enabled
        ? 'Pause'
        : 'Resume'
      : action === 'allow'
        ? enabled
          ? 'Allow'
          : 'Remove'
        : action === 'role'
          ? (enabled ? 'Grant' : 'Revoke') + ' ' + label(role)
          : label(action);
  const needsTarget = !['burn', 'pause'].includes(action);
  const input = { actor: p.name, action, target, role, enabled, amount: value };
  const key = JSON.stringify([input, p, to, live.paused, live.contract]);
  const reviewed = ready && review?.key === key;
  const change = () => {
    setReview(undefined);
    setError('');
  };
  let reason = '',
    units = 0n;
  if (!ready) reason = 'Wait for the local indexer to sync.';
  else if (p.name === 'observer') reason = 'Observer is read-only. Choose another account.';
  else if (policy) {
    if (action === 'role' && !p.roles.admin) reason = 'Choose an account with the Admin role.';
    if (action !== 'role' && !p.roles.policyManager)
      reason = 'Choose an account with the Policy Manager role.';
  } else if (live.paused) reason = 'Transfers, minting and burning are paused.';
  else if (action === 'mint' && !p.roles.issuer) reason = 'Choose an account with the Issuer role.';
  else if (action === 'transfer' && !p.allowed) reason = 'Sender is not on the allowlist.';
  else if (needsTarget && !to.allowed) reason = 'Recipient is not on the allowlist.';
  else
    try {
      units = parseTokenAmount(value || '0');
      if (!units) reason = 'Enter an amount greater than zero.';
      else if (action !== 'mint' && units > BigInt(p.balance)) reason = 'Insufficient balance.';
    } catch {
      reason = 'Enter a valid amount with up to 6 decimal places.';
    }
  async function run() {
    if (locked.current || reason) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setBlock('');
    setBlockHash('');
    setHash('');
    try {
      if (!reviewed) {
        setProgress('Simulating…');
        const { id } = await command<{ id: string }>('prepare', input);
        setReview({ key, id });
      } else {
        setProgress('Submitting…');
        setReview(undefined);
        const response = await command<{ hash: string }>('submit', {
          actor: p.name,
          id: review.id,
        });
        setHash(response.hash);
        setProgress('Waiting for receipt…');
        const result = await command<{ block: string; blockHash: string }>('receipt', response);
        setBlockHash(result.blockHash);
        setBlock(result.block);
        await client.invalidateQueries();
      }
    } catch (e) {
      setError((e as Error).message);
      setReview(undefined);
    } finally {
      setProgress('');
      setBusy(false);
      locked.current = false;
    }
  }
  return (
    <div className="actions">
      <section>
        <div className="tabs">
          {(policy ? ['allow', 'role', 'pause'] : ['mint', 'transfer', 'burn']).map((a) => (
            <button
              key={a}
              disabled={busy}
              aria-pressed={action === a}
              onClick={() => {
                select(a);
                change();
              }}
            >
              {a === 'allow'
                ? 'Allowlist'
                : a === 'role'
                  ? 'Roles'
                  : a === 'pause'
                    ? 'Pause control'
                    : label(a)}
            </button>
          ))}
        </div>
        <fieldset disabled={busy}>
          {needsTarget && (
            <label>
              {policy ? 'Account' : 'Recipient'}
              <select
                aria-label={policy ? 'Account' : 'Recipient'}
                value={target}
                onChange={(e) => {
                  change();
                  setTarget(e.target.value);
                }}
              >
                {live.people.map((x) => (
                  <option key={x.name} value={x.name}>
                    {label(x.name)} · {short(x.address)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {action === 'role' && (
            <label>
              Role
              <select
                aria-label="Role"
                value={role}
                onChange={(e) => {
                  change();
                  setRole(e.target.value as Role);
                }}
              >
                {(['issuer', 'policyManager', 'admin'] as const).map((x) => (
                  <option key={x} value={x}>
                    {label(x)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!policy && (
            <label>
              Amount · OADT
              <input
                value={value}
                onChange={(e) => {
                  change();
                  setValue(e.target.value);
                }}
                inputMode="decimal"
                placeholder="0.000000"
              />
            </label>
          )}
          <div className="preview">
            <ShieldCheck size={17} />
            {policy
              ? action === 'pause'
                ? 'Contract is ' + (live.paused ? 'paused' : 'active')
                : label(to.name) + ' · ' + (to.allowed ? 'Allowed' : 'Not allowed')
              : units.toString() + (units === 1n ? ' base unit' : ' base units')}
          </div>
          {reason && (
            <p role="status" className="hint">
              {reason}
            </p>
          )}
          {reviewed && (
            <div className="review">
              <b>Simulation passed</b>
              <p>
                {title} {policy ? '' : value + ' OADT'} {needsTarget ? '· ' + label(to.name) : ''} ·
                Signing as {label(p.name)}
              </p>
            </div>
          )}
          <button className="primary w-full" disabled={!!reason || busy} onClick={run}>
            {progress || (reviewed ? 'Confirm ' + title : 'Review ' + title)}{' '}
            <ArrowRight size={16} />
          </button>
          {reviewed && (
            <button className="cancel" onClick={change}>
              Cancel
            </button>
          )}
        </fieldset>
        {error && (
          <div role="alert" className="notice">
            {error}
          </div>
        )}
        {hash && (
          <div role="status" className="receipt">
            <b>{block ? 'Mined in block #' + block : 'Submitted'}</b>
            <code>{hash}</code>
            {block &&
              (indexed ? (
                <Link to={'/events?tx=' + hash}>View indexed activity →</Link>
              ) : (
                <p>
                  {audit.isError || !ready
                    ? 'Confirmation unavailable. Checking again…'
                    : missing
                      ? 'Receipt not found in canonical history. Check Events & Audit.'
                      : 'Waiting for confirmation'}
                </p>
              ))}
          </div>
        )}
      </section>
      <div className="stack">
        <section>
          <div className="bar">
            <h2>Signing account</h2>
            <LockKeyhole size={16} />
          </div>
          <div className="row">
            <span className="avatar">{label(p.name)[0]}</span>
            <div>
              <b>{label(p.name)}</b>
              <p>{short(p.address)}</p>
            </div>
            <b className="ml-auto">{amount(p.balance)} OADT</b>
          </div>
          <p className="meta">
            {Object.entries(p.roles)
              .filter(([, v]) => v)
              .map(([r]) => label(r))
              .join(' · ') || 'No assigned roles'}{' '}
            · {p.allowed ? 'Allowed' : 'Not allowed'}
          </p>
        </section>
        <section>
          <div className="bar">
            <h2>{policy ? 'Live permissions' : 'Transfer policy'}</h2>
            <span className={'dot ' + (live.paused ? 'amber' : '')}>
              {live.paused ? 'Paused' : 'Active'}
            </span>
          </div>
          {policy ? (
            live.people.map((x) => (
              <div className="permission" key={x.name}>
                <b>{label(x.name)}</b>
                <span>
                  {Object.entries(x.roles)
                    .filter(([, v]) => v)
                    .map(([r]) => label(r))
                    .join(', ')}
                </span>
                <small>{x.allowed ? 'Allowed' : 'Not allowed'}</small>
              </div>
            ))
          ) : (
            <div className="rules">
              <p>
                <Check size={15} /> Mint to an allowed account as Issuer.
              </p>
              <p>
                <Check size={15} /> Both transfer accounts must be allowed.
              </p>
              <p>
                <Check size={15} /> Burn your own balance, even after removal.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
