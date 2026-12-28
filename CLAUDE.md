# Forgejo-Plugin

- `plugin/`: das Claude-Plugin (Manifest, `.mcp.json`, Skill). Bei jedem Release `version` in `plugin.json` erhöhen.
- `server/`: Remote-MCP-Server (Node 22, ESM, ohne Build). Tools in `src/tools.js`, Login in `src/oauth.js`.
- Tests: `cd server && npm test`.
- Neue Tools mit `read`, `write` oder `destroy` anlegen (setzt die Tool-Annotationen). Pfade immer mit `R()`/`seg()` bauen.
- API-Referenz der Instanz: `/api/swagger`.
- Keine Secrets committen; das Repo wird öffentlich nach GitHub gespiegelt.
