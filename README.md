# forgejo-plugin

Claude-Plugin und Remote-MCP-Server für eine selbstgehostete Forgejo-Instanz.

## 1. Server starten

DNS für `forgejo-mcp.nebendahl.eu` auf den Server zeigen lassen, dann:

    cp .env.example .env        # SERVER_SECRET mit `openssl rand -hex 32` füllen
    docker compose up -d --build

Den Block aus `Caddyfile.snippet` ins Caddyfile übernehmen und Caddy neu laden.
Prüfen: `curl https://forgejo-mcp.nebendahl.eu/health` ergibt `ok`.

Der Server muss öffentlich per HTTPS erreichbar sein, weil Claude ihn aus der Cloud aufruft.

## 2. Token erstellen

Forgejo → Einstellungen → Anwendungen. Empfohlen: `read:user`, `write:repository`, `write:issue`, `read:organization`, `read:notification`.
Zum Anlegen von Repositories zusätzlich `write:user` bzw. `write:organization`.

## 3a. Nur für dich (ohne Einreichen)

In claude.ai unter Plugins den Upload-Dialog öffnen und `forgejo-plugin.zip` hochladen, danach den Konnektor `forgejo` verbinden.

## 3b. Ins Verzeichnis einreichen

1. Code nach Forgejo pushen.
2. Leeres GitHub-Repo anlegen und in Forgejo unter Repository-Einstellungen → Spiegel einen Push-Mirror dorthin einrichten.
3. Auf https://claude.ai/directory/manage: **Submit new → Plugin-Bundle**, Repository angeben, **Plugin path** = `plugin`.
4. Validieren, Angaben zum Datenschutz ausfüllen, absenden. Vor der Veröffentlichung muss das GitHub-Repo öffentlich sein.

Den Server zusätzlich als **MCP-Konnektor** einreichen (URL `https://forgejo-mcp.nebendahl.eu/mcp`).

**Grenze:** Ein Server bedient genau eine Instanz (`FORGEJO_URL`). Wer das gelistete Plugin installiert, braucht ein Konto auf deiner Instanz.

## Unterschiede zum GitHub-Plugin

Keine Code-Suche, keine Action-Logs, kein Copilot, Gists oder Security-Alerts.

## Zugriff entziehen

Das Access Token in Forgejo löschen.
