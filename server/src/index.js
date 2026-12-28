import { createApp } from './app.js';
import { normalizeInstance } from './instance.js';

const trim = (s) => s?.replace(/\/+$/, '');
const publicUrl = trim(process.env.PUBLIC_URL);
const forgejoUrl = trim(process.env.FORGEJO_URL) || undefined;
const secret = process.env.SERVER_SECRET;
if (!publicUrl || !secret || secret.length < 32) {
  console.error('PUBLIC_URL and SERVER_SECRET (at least 32 characters) must be set.');
  process.exit(1);
}
const trustedHosts = (process.env.TRUSTED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
// Fail at start, not at the first sign-in.
if (forgejoUrl) normalizeInstance(forgejoUrl, [new URL(forgejoUrl).hostname]);
const config = { publicUrl, forgejoUrl, secret, trustedHosts, contact: process.env.CONTACT, trustProxy: Number(process.env.TRUST_PROXY ?? 1) };
const port = Number(process.env.PORT ?? 3000);
createApp(config).listen(port, () => console.log(`forgejo-mcp on port ${port} → ${forgejoUrl ?? 'any instance'}`));
