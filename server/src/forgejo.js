// Kleiner Client für die Forgejo-API (/api/v1).

/** Kodiert einen Pfad segmentweise und verhindert Ausbrüche per "..". */
export function seg(value) {
  return String(value).split('/').filter(Boolean).map((s) => {
    if (s === '.' || s === '..') throw new Error('Ungültiger Pfad');
    return encodeURIComponent(s);
  }).join('/');
}

export function client({ url, token }) {
  return async function api(method, path, { query, body, text } = {}) {
    const target = new URL(`${url}/api/v1${path}`);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined) target.searchParams.set(k, String(v));
    }
    const res = await fetch(target, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: {
        authorization: `token ${token}`,
        accept: text ? 'text/plain' : 'application/json',
        ...(body && { 'content-type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`Forgejo ${res.status}: ${raw.slice(0, 500)}`);
    if (text) return raw;
    return raw ? JSON.parse(raw) : { ok: true };
  };
}
