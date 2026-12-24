import { randomUUID } from 'node:crypto';
import type { Connect } from 'vite';
import { connectLab, loadDeployment, type Actor } from '@onchain-atelier/token-lifecycle-sdk';
import { isHash } from 'viem';

// No client-supplied RPC endpoints, calldata, keys or arbitrary addresses.
export async function bridge(
  input: unknown,
  port: 8545 | 18545 | 28545,
  host: string,
): Promise<Connect.NextHandleFunction> {
  const d = loadDeployment(input);
  const sdk = await connectLab(d, port);
  const accounts = d.accounts;
  const names = Object.keys(accounts) as Actor[];
  type Ticket = Awaited<ReturnType<typeof sdk.prepareMint>>;
  const pending = new Map<string, { ticket: Ticket; expires: number }>();
  const roles = ['admin', 'issuer', 'policyManager'] as const;
  async function dispatch(data: Record<string, unknown>) {
    const { method, actor, target, amount, action, role, enabled, id, hash } = data;
    if (method === 'state') return sdk.readLabState();
    if (method === 'receipt' && typeof hash === 'string' && isHash(hash)) {
      const { receipt } = await sdk.readReceipt(hash);
      return { block: String(receipt.blockNumber), blockHash: receipt.blockHash, hash };
    }
    if (typeof actor !== 'string' || !names.includes(actor as Actor) || actor === 'observer')
      throw Error('Choose a signing account');
    const from = actor as Actor;
    for (const [key, item] of pending) if (item.expires < Date.now()) pending.delete(key);
    if (method === 'submit' && typeof id === 'string') {
      const item = pending.get(id);
      if (!item || item.ticket.actor !== from) throw Error('Review expired. Simulate again.');
      pending.delete(id);
      return { hash: await sdk.submitTransaction(item.ticket) };
    }
    if (method !== 'prepare' || typeof target !== 'string' || !names.includes(target as Actor))
      throw Error('Invalid request');
    const to = accounts[target as Actor];
    let ticket: Ticket;
    if (action === 'allow' && typeof enabled === 'boolean')
      ticket = await sdk.preparePolicyChange(from, { account: to, allowed: enabled });
    else if (action === 'pause' && typeof enabled === 'boolean')
      ticket = await sdk.preparePolicyChange(from, { paused: enabled });
    else if (action === 'role' && typeof enabled === 'boolean' && roles.some((r) => r === role))
      ticket = await sdk.prepareRoleChange(from, role as (typeof roles)[number], to, enabled);
    else if (typeof amount === 'string' && action === 'mint')
      ticket = await sdk.prepareMint(from, to, amount);
    else if (typeof amount === 'string' && action === 'transfer')
      ticket = await sdk.prepareTransfer(from, to, amount);
    else if (typeof amount === 'string' && action === 'burn')
      ticket = await sdk.prepareBurn(from, amount);
    else throw Error('Invalid operation');
    const key = randomUUID();
    if (pending.size >= 128) throw Error('Too many reviews. Try again in one minute.');
    pending.set(key, { ticket, expires: Date.now() + 60000 });
    return { id: key };
  }
  return async (req, res, next) => {
    if (req.url !== '/lab') return next();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method !== 'POST' ||
      req.headers.host !== host ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json'
    ) {
      res.statusCode = 403;
      res.end('{}');
      return;
    }
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) throw Error('Request too large');
      }
      res.end(
        JSON.stringify(await dispatch(JSON.parse(body)), (_, v) =>
          typeof v === 'bigint' ? String(v) : v,
        ),
      );
    } catch (e) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          error: e instanceof Error ? e.message.split('\n')[0] : 'Operation failed',
        }),
      );
    }
  };
}
