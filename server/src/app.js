import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { client } from './forgejo.js';
import { oauth } from './oauth.js';
import { tools, format } from './tools.js';
import { privacy } from './privacy.js';

export function createApp(config) {
  const { publicUrl, forgejoUrl, contact, trustProxy = 0 } = config;
  const auth = oauth(config);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.get('/health', (req, res) => res.send('ok'));
  app.get('/privacy', (req, res) => res.type('text/plain; charset=utf-8').send(privacy({ forgejoUrl, contact })));
  app.use(auth.router);

  app.post('/mcp', express.json({ limit: '5mb' }), async (req, res) => {
    const session = auth.verify(req.headers.authorization?.replace(/^Bearer /i, '') ?? '');
    if (!session) {
      res.set('www-authenticate', `Bearer resource_metadata="${publicUrl}/.well-known/oauth-protected-resource"`);
      return res.status(401).json({ error: 'invalid_token' });
    }
    const api = client(session);
    const server = new McpServer({ name: 'forgejo', version: '2.0.0' });
    for (const t of tools) {
      server.registerTool(t.name, { description: t.description, inputSchema: t.input, annotations: { title: t.name.replaceAll('_', ' '), ...t.annotations } },
        async (args) => {
          try {
            return { content: [{ type: 'text', text: format(await t.run(api, args)) }] };
          } catch (e) {
            return { isError: true, content: [{ type: 'text', text: e.message }] };
          }
        });
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => server.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all('/mcp', (req, res) => res.status(405).set('allow', 'POST').end());
  return app;
}
