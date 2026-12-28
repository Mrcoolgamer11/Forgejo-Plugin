// Minimaler OAuth-2.1-Server (DCR + PKCE) ohne Datenbank.
// Client-IDs, Codes und Tokens sind AES-256-GCM-verschlüsselte Nutzdaten.
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import express from 'express';
import { client } from './forgejo.js';

const HOSTED = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'];
const allowedRedirect = (uri) => {
  if (HOSTED.includes(uri)) return true;
  try {
    const u = new URL(uri); // Claude Code nutzt einen lokalen Port
    return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  } catch { return false; }
};

export function sealer(secret) {
  const key = createHash('sha256').update(secret).digest();
  return {
    seal(type, data, ttl) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([c.update(JSON.stringify({ ...data, type, exp: Date.now() + ttl * 1000 })), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url');
    },
    open(type, token) {
      try {
        const b = Buffer.from(token, 'base64url');
        const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 });
        d.setAuthTag(b.subarray(12, 28));
        const data = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]));
        return data.type === type && data.exp > Date.now() ? data : null;
      } catch { return null; }
    },
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const PARAMS = ['client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'response_type'];
const YEAR = 365 * 24 * 3600;

export function oauth({ publicUrl, forgejoUrl, secret }) {
  const box = sealer(secret);
  const used = new Map(); // eingelöste Codes (Einmalverwendung)
  const router = express.Router();
  router.use(express.urlencoded({ extended: false }), express.json());

  router.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], (req, res) =>
    res.json({ resource: `${publicUrl}/mcp`, authorization_servers: [publicUrl] }));
  router.get('/.well-known/oauth-authorization-server', (req, res) => res.json({
    issuer: publicUrl,
    authorization_endpoint: `${publicUrl}/authorize`,
    token_endpoint: `${publicUrl}/token`,
    registration_endpoint: `${publicUrl}/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
  }));

  router.post('/register', (req, res) => {
    const uris = req.body?.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || !uris.every(allowedRedirect)) {
      return res.status(400).json({ error: 'invalid_redirect_uri' });
    }
    res.status(201).json({
      client_id: box.seal('client', { uris }, 10 * YEAR),
      redirect_uris: uris,
      token_endpoint_auth_method: 'none',
    });
  });

  const validRequest = (p) => {
    const c = box.open('client', p.client_id);
    return c && c.uris.includes(p.redirect_uri) && p.response_type === 'code'
      && p.code_challenge && p.code_challenge_method === 'S256';
  };

  const page = (res, p, error) => {
    res.set({ 'x-frame-options': 'DENY', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
    res.type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Forgejo verbinden</title><style>:root{color-scheme:light dark}body{font:16px system-ui;max-width:28rem;margin:3rem auto;padding:0 1rem}input,button{width:100%;box-sizing:border-box;padding:.7rem;margin:.4rem 0;font:inherit}</style>
<h1>Forgejo verbinden</h1><p>Instanz: <b>${esc(forgejoUrl)}</b></p>
${error ? `<p role="alert"><b>${esc(error)}</b></p>` : ''}
<form method="post" action="${esc(publicUrl)}/authorize">${PARAMS.map((k) => `<input type="hidden" name="${k}" value="${esc(p[k])}">`).join('')}
<label>Access Token<input type="password" name="token" required autocomplete="off"></label><button>Verbinden</button></form>
<p><a href="${esc(forgejoUrl)}/user/settings/applications" target="_blank" rel="noopener">Token in Forgejo erstellen</a>. Claude erhält genau die Rechte dieses Tokens.</p>`);
  };

  router.get('/authorize', (req, res) =>
    validRequest(req.query) ? page(res, req.query) : res.status(400).send('Ungültige Anfrage'));

  router.post('/authorize', async (req, res) => {
    const p = req.body ?? {};
    if (!validRequest(p)) return res.status(400).send('Ungültige Anfrage');
    const token = String(p.token ?? '').trim();
    try {
      await client({ url: forgejoUrl, token })('GET', '/user');
    } catch {
      return page(res, p, 'Token abgelehnt. Er braucht mindestens "read:user".');
    }
    const code = box.seal('code', { token, cid: p.client_id, uri: p.redirect_uri, challenge: p.code_challenge, jti: randomUUID() }, 120);
    const target = new URL(p.redirect_uri);
    target.searchParams.set('code', code);
    if (p.state) target.searchParams.set('state', p.state);
    res.redirect(302, target.href);
  });

  router.post('/token', (req, res) => {
    res.set('cache-control', 'no-store');
    const p = req.body ?? {};
    let grant;
    if (p.grant_type === 'authorization_code') {
      const c = box.open('code', p.code);
      const challenge = createHash('sha256').update(String(p.code_verifier)).digest('base64url');
      for (const [id, exp] of used) if (exp < Date.now()) used.delete(id);
      if (c && !used.has(c.jti) && c.cid === p.client_id && c.uri === p.redirect_uri && c.challenge === challenge) {
        used.set(c.jti, c.exp);
        grant = c;
      }
    } else if (p.grant_type === 'refresh_token') {
      const r = box.open('refresh', p.refresh_token);
      if (r && r.cid === p.client_id) grant = r;
    }
    if (!grant) return res.status(400).json({ error: 'invalid_grant' });
    const data = { token: grant.token, cid: grant.cid };
    res.json({
      access_token: box.seal('access', data, 3600),
      refresh_token: box.seal('refresh', data, YEAR / 4),
      token_type: 'Bearer',
      expires_in: 3600,
    });
  });

  return { router, verify: (t) => box.open('access', t)?.token ?? null };
}
