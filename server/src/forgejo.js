// Small client for the Forgejo API (/api/v1).
import { request } from './instance.js';

/** Encodes a path segment by segment and blocks escapes via "..". */
export function seg(value) {
  return String(value).split('/').filter(Boolean).map((s) => {
    if (s === '.' || s === '..') throw new Error('Invalid path');
    return encodeURIComponent(s);
  }).join('/');
}

export function client({ url, token, trustedHosts }) {
  return async function api(method, path, { query, body, text } = {}) {
    const target = new URL(`${url}/api/v1${path}`);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined) target.searchParams.set(k, String(v));
    }
    const res = await request(target, {
      method,
      trustedHosts,
      headers: {
        authorization: `token ${token}`,
        accept: text ? 'text/plain' : 'application/json',
        'user-agent': 'forgejo-mcp',
        ...(body && { 'content-type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`Forgejo ${res.status}: ${res.text.slice(0, 500)}`);
    if (text) return res.text;
    return res.text ? JSON.parse(res.text) : { ok: true };
  };
}
