import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createApp } from '../src/app.js';
import { seg } from '../src/forgejo.js';

const listen = (s) => new Promise((r) => s.listen(0, () => r(`http://127.0.0.1:${s.address().port}`)));

test('seg verhindert Pfadausbruch', () => {
  assert.throws(() => seg('a/../b'));
  assert.equal(seg('feature/x y'), 'feature/x%20y');
});

test('OAuth-Ablauf und Tool-Aufruf', async (t) => {
  const forgejo = createServer((req, res) => {
    res.writeHead(req.headers.authorization === 'token gut' ? 200 : 401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ login: 'tester' }));
  });
  const forgejoUrl = await listen(forgejo);
  const config = { publicUrl: '', forgejoUrl, secret: 'x'.repeat(32) };
  const server = createServer();
  const base = await listen(server);
  config.publicUrl = base;
  server.on('request', createApp(config));
  t.after(() => { server.close(); forgejo.close(); });

  const redirect_uri = 'https://claude.ai/api/mcp/auth_callback';
  const json = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  assert.equal((await json('/register', { redirect_uris: ['https://evil.example/cb'] })).status, 400);
  const { client_id } = await (await json('/register', { redirect_uris: [redirect_uri] })).json();

  const verifier = 'v'.repeat(50);
  const code_challenge = createHash('sha256').update(verifier).digest('base64url');
  const form = (path, data) => fetch(base + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams(data) });
  const res = await form('/authorize', { client_id, redirect_uri, code_challenge, code_challenge_method: 'S256', response_type: 'code', state: 's', token: 'gut' });
  assert.equal(res.status, 302);
  const code = new URL(res.headers.get('location')).searchParams.get('code');

  const grant = { grant_type: 'authorization_code', code, client_id, redirect_uri, code_verifier: verifier };
  const tokens = await (await form('/token', grant)).json();
  assert.ok(tokens.access_token);
  assert.equal((await form('/token', grant)).status, 400, 'Code nur einmal nutzbar');

  assert.equal((await json('/mcp', {})).status, 401);
  const headers = { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json, text/event-stream' };
  const rpc = async (method, params) => (await json('/mcp', { jsonrpc: '2.0', id: 1, method, params }, headers)).json();
  const list = await rpc('tools/list', {});
  assert.ok(list.result.tools.length > 40);
  console.log('Tools:', list.result.tools.length);
  const me = await rpc('tools/call', { name: 'get_me', arguments: {} });
  assert.match(me.result.content[0].text, /tester/);
});
