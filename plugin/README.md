# Forgejo Connector (Unofficial)

Work with your Forgejo instance from Claude: browse and edit repositories, manage branches, issues and pull requests, review code, create releases and start Actions workflows. This is an unofficial plugin and not affiliated with Forgejo.

## What the tools can do

The tools do not only read. With your access token they can also write in your name: create repositories and forks, create, edit and delete files, create and delete branches, create, edit and close issues and pull requests, post comments and reviews, request reviewers, merge pull requests, create releases and start Actions workflows. They cannot make payments or change account or access settings. What is possible is limited by the scopes of the token you provide.

## Use it

Add the plugin and connect the `mrcoolgamer11-forgejo` connector. On the sign-in page, enter the address of your instance and a Forgejo access token (Settings → Applications). Then ask, for example:

- "Which pull requests are open in my repository?"
- "Review pull request 12 and comment on problems."
- "Create an issue for the bug we just discussed."

Your instance must be publicly reachable over HTTPS.

## Data

Requests and their results pass through the MCP server at forgejo-mcp.nebendahl.eu to the instance you enter. The server keeps no database and stores no repository content. Your instance address and access token are encrypted inside the sign-in tokens that Claude holds. Privacy policy: https://forgejo-mcp.nebendahl.eu/privacy

Source code and instructions for running your own server are in the repository root.
