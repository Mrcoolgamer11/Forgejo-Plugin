import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createApp } from '../src/app.js';
import { seg } from '../src/forgejo.js';
import { isPublicAddress, normalizeInstance, request } from '../src/instance.js';

const listen = (s) => new Promise((r) => s.listen(0, () => r(`http://127.0.0.1:${s.address().port}`)));

test('seg blocks path escapes', () => {
  assert.throws(() => seg('a/../b'));
  assert.equal(seg('feature/x y'), 'feature/x%20y');
});

const redirect_uri = 'https://claude.ai/api/mcp/auth_callback';
const verifier = 'v'.repeat(50);
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const form = (url, data) => fetch(url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(data) });

async function startApp(t, config) {
  const server = createServer();
  const base = await listen(server);
  server.on('request', createApp({ publicUrl: base, secret: 'x'.repeat(32), ...config }));
  t.after(() => server.close());
  return base;
}

async function authorize(base, fields) {
  const { client_id } = await (await post(`${base}/register`, { redirect_uris: [redirect_uri] })).json();
  const code_challenge = createHash('sha256').update(verifier).digest('base64url');
  const res = await form(`${base}/authorize`, { client_id, redirect_uri, code_challenge, code_challenge_method: 'S256', response_type: 'code', state: 's', ...fields });
  return { res, client_id };
}

async function signIn(base, fields) {
  const { res, client_id } = await authorize(base, fields);
  assert.equal(res.status, 302);
  const code = new URL(res.headers.get('location')).searchParams.get('code');
  const grant = { grant_type: 'authorization_code', code, client_id, redirect_uri, code_verifier: verifier };
  const tokens = await (await form(`${base}/token`, grant)).json();
  assert.ok(tokens.access_token);
  const headers = { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json, text/event-stream' };
  const rpc = async (method, params) => (await post(`${base}/mcp`, { jsonrpc: '2.0', id: 1, method, params }, headers)).json();
  return { rpc, grant, tokens, client_id };
}

test('locked to one instance: OAuth flow and tool call', async (t) => {
  const forgejo = createServer((req, res) => {
    res.writeHead(req.headers.authorization === 'token good' ? 200 : 401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ login: 'tester' }));
  });
  const forgejoUrl = await listen(forgejo);
  t.after(() => forgejo.close());
  const base = await startApp(t, { forgejoUrl });

  assert.equal((await post(`${base}/register`, { redirect_uris: ['https://evil.example/cb'] })).status, 400);
  const { rpc, grant, tokens, client_id } = await signIn(base, { token: 'good' });
  assert.equal((await form(`${base}/token`, grant)).status, 400, 'code works only once');
  const refreshed = await form(`${base}/token`, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id });
  assert.equal(refreshed.status, 200);
  assert.equal((await post(`${base}/mcp`, {})).status, 401);

  const list = await rpc('tools/list', {});
  assert.ok(list.result.tools.length > 40);
  for (const tool of list.result.tools) {
    assert.ok(tool.name.length <= 64 && tool.annotations.title && typeof tool.annotations.readOnlyHint === 'boolean', tool.name);
  }
  const me = await rpc('tools/call', { name: 'get_me', arguments: {} });
  assert.match(me.result.content[0].text, /tester/);
});

test('instance addresses are normalized and private targets refused', () => {
  assert.equal(normalizeInstance('git.example.com/'), 'https://git.example.com');
  assert.equal(normalizeInstance('https://example.com/forgejo/api/v1'), 'https://example.com/forgejo');
  for (const bad of ['http://git.example.com', 'https://127.0.0.1', 'https://[::1]', 'https://192.168.1.5', 'https://2130706433',
    'https://[::ffff:10.0.0.1]', 'https://user:pw@git.example.com', 'https://git.example.com/?a=1', 'file:///etc/passwd', '']) {
    assert.throws(() => normalizeInstance(bad), bad);
  }
  for (const ip of ['169.254.169.254', '10.1.2.3', '100.64.0.1', 'fd00::1', 'fe80::1', '64:ff9b::a00:1']) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ['1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPublicAddress(ip), true, ip);
});

test('a host name resolving to a private address is not contacted', async () => {
  await assert.rejects(request(new URL('https://localhost:1/')), /not a public address/);
});

test('each user connects to their own instance', async (t) => {
  const fake = async (name) => {
    const s = createServer((req, res) => {
      res.writeHead(req.headers.authorization === `token ${name}` ? 200 : 401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ login: name }));
    });
    const url = await listen(s);
    t.after(() => s.close());
    return url;
  };
  const alice = await fake('alice');
  const bob = await fake('bob');
  const base = await startApp(t, { trustedHosts: ['127.0.0.1'] });
  for (const [name, instance] of [['alice', alice], ['bob', bob]]) {
    const { rpc } = await signIn(base, { instance, token: name });
    const me = await rpc('tools/call', { name: 'get_me', arguments: {} });
    assert.match(me.result.content[0].text, new RegExp(name));
  }
});

test('without TRUSTED_HOSTS a local instance is refused at sign-in', async (t) => {
  const base = await startApp(t, {});
  const { res } = await authorize(base, { instance: 'https://127.0.0.1', token: 'x' });
  assert.equal(res.status, 200);
  assert.match(await res.text(), /not publicly reachable/);
});
