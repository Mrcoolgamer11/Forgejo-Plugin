import { createApp } from './app.js';

const trim = (s) => s?.replace(/\/+$/, '');
const publicUrl = trim(process.env.PUBLIC_URL);
const forgejoUrl = trim(process.env.FORGEJO_URL);
const secret = process.env.SERVER_SECRET;
if (!publicUrl || !forgejoUrl || !secret || secret.length < 32) {
  console.error('PUBLIC_URL, FORGEJO_URL und SERVER_SECRET (mind. 32 Zeichen) müssen gesetzt sein.');
  process.exit(1);
}
const port = Number(process.env.PORT ?? 3000);
createApp({ publicUrl, forgejoUrl, secret }).listen(port, () => console.log(`forgejo-mcp auf Port ${port} → ${forgejoUrl}`));
