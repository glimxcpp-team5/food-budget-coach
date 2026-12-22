// Runs the food budget coach on your laptop with live Swiggy menus.
// Start:  node server.mjs   then open http://localhost:3000
// Needs Node 18 or newer. Nothing to install. Sign-in happens on Swiggy's own page.
import http from 'node:http';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';

const PORT = Number(process.env.PORT || 3000);
const BASE = process.env.SWIGGY_MCP_BASE || 'https://mcp.swiggy.com';
const HOME = `http://localhost:${PORT}`;
const REDIRECT = `${HOME}/callback`;
// Read-only tools. Ordering and cart tools are left out on purpose, so no real order can be placed.
const ALLOWED = new Set(['get_addresses', 'get_food_orders', 'search_restaurants', 'search_menu', 'fetch_food_coupons']);

let clientId, pending, token, session, nextId = 1; // kept in memory only
const b64 = (b) => b.toString('base64url');

async function post(url, body, form) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json', accept: 'application/json' },
    body: form ? new URLSearchParams(body) : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Swiggy sign-in answered ${r.status}`);
  return r.json();
}

async function login() {
  if (!clientId) {
    const c = await post(`${BASE}/auth/register`, {
      client_name: 'Food budget coach (student prototype)', redirect_uris: [REDIRECT],
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none',
    });
    clientId = c.client_id;
  }
  const verifier = b64(crypto.randomBytes(32));
  pending = { verifier, state: b64(crypto.randomBytes(16)) };
  return `${BASE}/auth/authorize?` + new URLSearchParams({
    response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, state: pending.state, scope: 'mcp:tools',
    code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
  });
}

async function callback(q) {
  if (!pending || q.get('state') !== pending.state || !q.get('code')) throw new Error('Sign-in did not match. Please try again.');
  const { verifier } = pending; pending = null;
  const t = await post(`${BASE}/auth/token`, {
    grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier,
  }, true);
  token = t.access_token; session = undefined;
}

async function rpc(method, params, notify) {
  const id = nextId++;
  const r = await fetch(`${BASE}/food`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: {
      'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`,
      ...(session?.id ? { 'mcp-session-id': session.id } : {}), ...(session?.v ? { 'mcp-protocol-version': session.v } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', method, ...(params ? { params } : {}), ...(notify ? {} : { id }) }),
  });
  if (r.status === 401) { token = undefined; session = undefined; throw new Error('Sign-in expired. Sign in again'); }
  if (!r.ok) { if (r.status === 404) session = undefined; throw new Error(`Swiggy answered ${r.status}`); }
  if (notify) return { headers: r.headers };
  const text = await r.text();
  const parts = (r.headers.get('content-type') || '').includes('event-stream')
    ? text.split(/\r?\n\r?\n/).map((e) => e.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('\n')).filter((d) => d.trim())
    : [text];
  const msg = parts.map((p) => JSON.parse(p)).find((m) => m.id === id);
  if (!msg) throw new Error('Swiggy sent no answer');
  if (msg.error) throw new Error(msg.error.message);
  return { result: msg.result, headers: r.headers };
}

async function open() {
  const { result, headers } = await rpc('initialize', {
    protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'food-budget-coach', version: '1.0.0' },
  });
  session = { id: headers.get('mcp-session-id'), v: result.protocolVersion };
  await rpc('notifications/initialized', undefined, true);
}
let opening;
async function tool(name, args) {
  if (!ALLOWED.has(name)) throw new Error('This prototype does not use that tool');
  if (!token) throw new Error('Not signed in');
  if (!session) await (opening ??= open().finally(() => { opening = undefined; }));
  const { result } = await rpc('tools/call', { name, arguments: args });
  if (result.isError) throw new Error(result.content?.[0]?.text || 'Swiggy could not do that');
  const out = result.structuredContent ?? JSON.parse(result.content[0].text);
  if (name === 'get_addresses') { // send the page only ids, never the address or phone number
    const d = out.data ?? out;
    return { data: { addresses: (d.addresses || []).map((a) => ({ id: a.id })), resolution: { defaultAddressId: d.resolution?.defaultAddressId } } };
  }
  if (out.success === false) throw new Error(out.error?.message || 'Swiggy could not do that');
  if (name === 'get_food_orders') { // totals and dates only: no dishes, restaurants or order numbers reach the page
    const d = out.data ?? out;
    return { data: { orders: (d.orders || []).filter((o) => !/cancel|fail|reject/i.test(`${o.orderStatus} ${o.orderDeliveryStatus || ''}`))
      .map((o) => ({ total: Number(String(o.orderTotal).replace(/[^0-9.]/g, '').replace(/^\.+/, '')), time: /^\d{10,13}$/.test(o.orderedTime) ? Number(String(o.orderedTime).padEnd(13, '0')) : o.orderedTime })) } };
  }
  return out;
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, HOME);
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  try {
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) return json(403, { error: 'Local use only' });
    if (u.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(await readFile(new URL('./index.html', import.meta.url))); }
    if (u.pathname === '/api/status') return json(200, { connected: !!token });
    if (u.pathname === '/login') { res.writeHead(302, { location: await login() }); return res.end(); }
    if (u.pathname === '/callback') { await callback(u.searchParams); res.writeHead(302, { location: '/' }); return res.end(); }
    if (u.pathname === '/api/tool' && req.method === 'POST') {
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return json(415, { error: 'JSON only' });
      let b = ''; for await (const c of req) { b += c; if (b.length > 1e5) return json(413, { error: 'Too large' }); }
      const { tool: name, args } = JSON.parse(b);
      console.log('MCP call:', name);
      return json(200, await tool(name, args || {}));
    }
    json(404, { error: 'Not found' });
  } catch (e) {
    if (e.name === 'TimeoutError') e = new Error('Swiggy took too long to answer');
    console.error(e.message);
    if (u.pathname.startsWith('/api')) return json(502, { error: e.message });
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }); res.end(`${e.message}\n\nGo back to ${HOME} and try again.`);
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Open ${HOME}`));
