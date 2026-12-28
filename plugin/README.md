# Forgejo

Work with a self-hosted Forgejo instance from Claude: browse and edit repositories, manage branches, issues and pull requests, review code, create releases and start Actions workflows.

## Use it

Add the plugin, connect the `forgejo` connector and enter a Forgejo access token on the sign-in page. Then ask, for example, "Which pull requests are open in my repository?"

The connector in this build serves the instance at git.nebendahl.eu. To use your own instance, host the server from this repository and change the URL in `.mcp.json`.

## Data

Requests and their results pass through the MCP server at forgejo-mcp.nebendahl.eu to the Forgejo instance. The server keeps no database and stores no repository content. Your access token is encrypted inside the sign-in tokens that Claude holds.
