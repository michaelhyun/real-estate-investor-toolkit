/* Speaks MCP to the online connection with a stand-in for Supabase, and checks
   who gets in, what is saved, and that a person's own numbers survive. */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import assert from 'node:assert/strict';

const BASE = 'https://test.supabase.co', URL_ = `${BASE}/functions/v1/toolkit-mcp`;
const USERS = { 'token-a': 'user-a', 'token-b': 'user-b' };
let rows = [], beforePatch = null, handler;
const real = globalThis.fetch;
const json = (x, status = 200) => new Response(JSON.stringify(x), { status });

/* just enough of Supabase: one table, seen through row-level security */
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url), user = USERS[new Headers(init.headers).get('authorization')?.replace('Bearer ', '')];
  if (u.origin !== BASE) return real(url, init);
  if (u.pathname === '/auth/v1/user') return user ? json({ id: user }) : json({ msg: 'bad token' }, 403);
  assert.ok(user, 'every database call carries a token');
  if (u.pathname.endsWith('/multifamily_settings')) return json([{ data: { targets: { dscr: { value: 1.3, required: true } } } }]);
  const eq = k => u.searchParams.get(k)?.replace(/^eq\./, '');
  if (init.method === 'POST') { const r = JSON.parse(init.body); assert.equal(r.user_id, user); rows.push({ ...r, updated_at: 'now' }); return json([r]); }
  if (init.method === 'PATCH') { beforePatch?.(); beforePatch = null; }
  const mine = rows.filter(r => r.user_id === user && (!eq('id') || r.id === eq('id')) && (!eq('data->>savedAt') || r.data.savedAt === eq('data->>savedAt')));
  if (init.method === 'PATCH') mine.forEach(r => Object.assign(r, JSON.parse(init.body)));
  return json(mine);
};
globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: BASE, SUPABASE_ANON_KEY: 'public' })[k] }, serve: h => { handler = h; } };
await import('../../supabase/functions/toolkit-mcp/index.js');

/* ---- signing in ---- */
const out = await handler(new Request(URL_, { method: 'POST', body: '{}' }));
assert.equal(out.status, 401);
const meta = /resource_metadata="([^"]+)"/.exec(out.headers.get('www-authenticate'))[1];
const doc = await (await handler(new Request(meta))).json();
assert.equal(doc.resource, URL_);
assert.deepEqual(doc.authorization_servers, [`${BASE}/auth/v1`]);
assert.equal((await handler(new Request(URL_, { method: 'POST', headers: { authorization: 'Bearer nope' }, body: '{}' }))).status, 401);

const as = async token => {
  const c = new Client({ name: 'test', version: '0' });
  await c.connect(new StreamableHTTPClientTransport(new URL(URL_), { fetch: (u, i) => handler(new Request(u, i)), requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return c;
};
const a = await as('token-a'), b = await as('token-b');
const raw = (c, name, args) => c.callTool({ name, arguments: args });
const call = async (c, name, args = {}) => { const r = await raw(c, name, args); assert.ok(!r.isError, `${name}: ${r.content[0].text}`); return JSON.parse(r.content[0].text); };

assert.deepEqual((await a.listTools()).tools.map(t => t.name), ['list_multifamily_deals', 'get_multifamily_deal', 'create_multifamily_deal', 'update_multifamily_deal', 'calculate_multifamily_deal']);

/* ---- filling a deal ---- */
const units = Array.from({ length: 40 }, (_, i) => ({ unit: `${i + 1}`, sqft: 800, status: i < 36 ? 'occupied' : 'vacant', market: 1100, rent: i < 36 ? 1000 : 0 }));
const deal = { name: 'Elm Court', price: 3_000_000, buildings: [{ name: 'Elm', types: [{ name: '2 bed', list: units }] }],
  t12: { t12: { gpr: 480000, vac: 48000, ins: 20000, pay: 60000, rm: 40000, water: 30000, mgt: 17000, tax: 34000 } } };
const made = await call(a, 'create_multifamily_deal', { deal });
assert.equal(made.results.rent_roll.units, 40);
assert.equal(made.results.rent_roll.rent_a_month, 36000);
assert.equal(made.results.t12_totals.t12.noi, 480000 - 48000 - 201000);
assert.equal(made.results.targets.dscr.target, 1.3);
assert.ok(made.results.most_you_can_pay > 0);
assert.equal(made.link, `https://tools.michaelhyunn.com/multifamily/?deal=${made.id}`);
assert.equal(rows[0].data.savedBy, 'claude');

/* a tenant's name is refused, and nothing is saved */
const named = await raw(a, 'create_multifamily_deal', { deal: { ...deal, buildings: [{ name: 'Elm', types: [{ name: '2 bed', list: [{ ...units[0], tenant: 'Pat Doe' }] }] }] } }).catch(e => ({ isError: true, content: [{ text: String(e) }] }));
assert.ok(named.isError);
assert.equal(rows.length, 1);

/* ---- the person's own numbers ---- */
Object.assign(rows[0].data, { price: 2_900_000, savedAt: new Date().toISOString(), savedBy: 'you' });
const up = await call(a, 'update_multifamily_deal', { id: made.id, deal: { price: 3_100_000, exitCap: 7 } });
assert.deepEqual(up.kept.map(k => k.field), ['price']);
assert.deepEqual(up.changed.map(k => k.field), ['exitCap']);
assert.equal(rows[0].data.price, 2_900_000);
await call(a, 'update_multifamily_deal', { id: made.id, deal: { price: 3_100_000 }, replace: ['price'] });
assert.equal(rows[0].data.price, 3_100_000);

/* a save on the page in the middle of an update is not lost */
beforePatch = () => Object.assign(rows[0].data, { rate: 5.5, savedAt: new Date(Date.now() + 5000).toISOString(), savedBy: 'you' });
await call(a, 'update_multifamily_deal', { id: made.id, deal: { io: 2 } });
assert.equal(rows[0].data.rate, 5.5);
assert.equal(rows[0].data.io, 2);

/* ---- reading and testing ---- */
const before = JSON.stringify(rows);
const what = await call(a, 'calculate_multifamily_deal', { id: made.id, deal: { price: 2_000_000 } });
assert.equal(what.results.at_this_price.price, 2_000_000);
assert.equal((await call(a, 'calculate_multifamily_deal', { deal })).results.rent_roll.units, 40);
const got = await call(a, 'get_multifamily_deal', { id: made.id });
assert.equal(got.inputs.buildings[0].types[0].listed_units, 40);
assert.equal((await call(a, 'get_multifamily_deal', { id: made.id, include_units: true })).inputs.buildings[0].types[0].list.length, 40);
assert.equal(JSON.stringify(rows), before);
assert.equal((await call(a, 'list_multifamily_deals')).deals.length, 1);

/* ---- somebody else ---- */
assert.deepEqual((await call(b, 'list_multifamily_deals')).deals, []);
assert.ok((await raw(b, 'update_multifamily_deal', { id: made.id, deal: { price: 1 } })).isError);
assert.ok((await raw(b, 'get_multifamily_deal', { id: made.id })).isError);

console.log('online connection: all checks passed');
await a.close(); await b.close();
