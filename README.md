# Forgejo Connector (Unofficial)

Claude plugin and remote MCP server for Forgejo. Each user signs in with the address of their own instance and an access token.

This is an unofficial project and not affiliated with Forgejo.

## Use it

1. Add the plugin in Claude and connect the `mrcoolgamer11-forgejo` connector.
2. On the sign-in page, enter your instance address (for example `https://forgejo.example.com`) and an access token.
3. Ask something like "Which pull requests are open in my repository?"

Create the token in Forgejo under Settings → Applications. Recommended scopes: `read:user`, `write:repository`, `write:issue`, `read:organization`, `read:notification`. To create repositories, add `write:user` or `write:organization`.

The hosted server can only reach instances that are publicly available over HTTPS. For an instance in a private network, run your own server.

## Run your own server

    cp .env.example .env        # set SERVER_SECRET with `openssl rand -hex 32`
    docker compose up -d --build

Adjust the domain in `Caddyfile.snippet`, add it to your Caddyfile and reload Caddy. `curl https://your-domain/health` returns `ok`. Claude calls the server from the cloud, so it needs public HTTPS.

Then add `https://your-domain/mcp` in Claude as a custom connector.

| Variable | Meaning |
| --- | --- |
| `PUBLIC_URL` | Public address of this server |
| `SERVER_SECRET` | At least 32 characters; encrypts the sign-in tokens |
| `CONTACT` | Contact shown on `/privacy` |
| `FORGEJO_URL` | Optional: lock the server to one instance |
| `TRUSTED_HOSTS` | Optional: hosts that may use private addresses or http |
| `TRUST_PROXY` | Number of reverse proxies in front (default 1, use 0 without a proxy) |

## Submit to the Claude directory

1. Create a GitHub repository and set up a push mirror to it in Forgejo (repository settings → Mirror).
2. On https://claude.ai/directory/manage choose **Submit new → Plugin bundle**, select the repository and set **Plugin path** to `plugin`.
3. Submit the server as a **connector** too: URL `https://forgejo-mcp.nebendahl.eu/mcp`, authentication OAuth with dynamic client registration.
4. The GitHub repository must be public before the listing goes live.

## Not included

No code search, no Actions logs.

## Revoke access

Delete the access token in Forgejo.

## What the tools can do

The tools do not only read. With your access token they can also write in your name: create repositories and forks, create, edit and delete files, create and delete branches, create, edit and close issues and pull requests, post comments and reviews, request reviewers, merge pull requests, create releases and start Actions workflows. They cannot make payments or change account or access settings. What is possible is limited by the scopes of the token you provide.