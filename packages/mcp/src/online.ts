/* The online connection: lets Claude list, read, fill in and calculate the
   signed-in person's multifamily deals from any chat.

   Runs as a Supabase Edge Function. It holds no key of its own beyond the
   public one: every database call carries the caller's token, so row-level
   security decides what they can see. There is no delete tool, and the
   database refuses a delete that comes through a connected app. */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { registerMultifamily, type Row, type Store } from './multifamily';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void };

const BASE = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
const KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SITE = (Deno.env.get('TOOLKIT_SITE_URL') ?? 'https://tools.michaelhyunn.com').replace(/\/$/, '');
const RESOURCE = `${BASE}/functions/v1/toolkit-mcp`;
const METADATA = '/.well-known/oauth-protected-resource';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'www-authenticate',
};
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS, ...headers } });

/** The deals table, seen as the person who signed in. */
function storeFor(token: string, userId: string): Store {
  const call = async (path: string, init: RequestInit = {}): Promise<Row[]> => {
    const r = await fetch(`${BASE}/rest/v1/${path}`, { ...init, headers: {
      apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...init.headers } });
    if (!r.ok) {
      console.error('database', r.status, await r.text());
      throw new Error(`The toolkit's database did not accept that (error ${r.status}). Nothing was saved.`);
    }
    return r.json();
  };
  const q = encodeURIComponent;
  return {
    list: () => call('multifamily_deals?select=id,name,data,updated_at&order=updated_at.desc'),
    get: async id => (await call(`multifamily_deals?select=id,name,data,updated_at&id=eq.${q(id)}`))[0] ?? null,
    insert: async deal => { await call('multifamily_deals', { method: 'POST', body: JSON.stringify({ id: deal.id, user_id: userId, name: deal.name, data: deal }) }); },
    update: async (deal, base) => {
      const at = base ? `data->>savedAt=eq.${q(base)}` : 'data->>savedAt=is.null';
      return (await call(`multifamily_deals?id=eq.${q(deal.id)}&${at}&select=id`, { method: 'PATCH', body: JSON.stringify({ name: deal.name, data: deal }) })).length > 0;
    },
    targets: async () => (await call('multifamily_settings?select=data') as any[])[0]?.data?.targets ?? null,
  };
}

const signIn = (why?: string) => json({ error: why ?? 'Sign in to the Investor Toolkit first.' }, 401, {
  'WWW-Authenticate': `Bearer ${why ? 'error="invalid_token", ' : ''}resource_metadata="${RESOURCE}${METADATA}", scope="email"`,
});

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (new URL(req.url).pathname.endsWith(METADATA)) {
    return json({ resource: RESOURCE, authorization_servers: [`${BASE}/auth/v1`], scopes_supported: ['email'], bearer_methods_supported: ['header'], resource_name: 'Investor Toolkit' });
  }
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) return signIn();
  /* Supabase checks the signature, the expiry and that the session is still open */
  const who = await fetch(`${BASE}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${token}` } });
  if (who.status >= 500) return json({ error: 'The sign-in service is not answering. Try again in a minute.' }, 503);
  const user = who.ok ? await who.json() as { id?: string } : null;
  if (!user?.id) return signIn('That sign-in has expired.');

  const server = new McpServer({ name: 'investor-toolkit-online', version: '0.1.0' }, { instructions:
    "Fills in the person's Multifamily Underwriter from a rent roll and T12. Read the files yourself, match the seller's accounts to the T12 rows, then create the deal. Compare the totals you get back with the totals printed in the files, tell the person about any difference and which accounts went into which row, and give them the link. Never send tenant names." });
  registerMultifamily(server as unknown as Parameters<typeof registerMultifamily>[0], storeFor(token, user.id), SITE);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  const headers = new Headers(res.headers);
  Object.entries(CORS).forEach(([k, v]) => headers.set(k, v));
  return new Response(res.body, { status: res.status, headers });
}

Deno.serve(async req => {
  try { return await handle(req); } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong on the server.' }, 500);
  }
});
