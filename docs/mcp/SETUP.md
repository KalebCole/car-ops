# MCP setup

This project ships portable MCP presets for Claude Code, Grok Build, Codex, and T3 Code.
All configs use environment placeholders or host env passthrough only, so no secrets are committed.

## Included servers

- `@playwright/mcp` for interactive browser scouting and carrier-agnostic quoting.
- `@gongrzhe/server-gmail-autoauth-mcp` for Gmail workflows.
- `@cocal/google-calendar-mcp` for optional scheduling workflows used in v0.0.2 flows.

## 1) Playwright MCP

Playwright MCP supports live site workflows for:

- Car listing and dealer workflow scouting.
- Carrier-agnostic insurance quoting flows.
- GEICO, State Farm, Liberty Mutual, USAA, Insurify, and The Zebra flows.
- Human pause points only for captcha and account verification.

Example entry (already included in configs):

```json
{
  "playwright": {
    "command": "npx",
    "args": ["-y", "@playwright/mcp@latest"]
  }
}
```

## 2) Gmail and Google Calendar MCP

Set these variables in your shell profile or runtime environment:

- `GOOGLE_OAUTH_CREDENTIALS`
- `GOOGLE_OAUTH_TOKEN`

Then use the provided config files:

- `/.mcp.json`
- `/.cursor/mcp.json` (Grok Build)
- `/.codex/config.toml`
- `/docs/mcp/t3-code-settings.snippet.json`

### Fallbacks if Google MCP is not connected

- Email: use `gws` or direct Gmail API scripts.
- Scheduling: generate and send `.ics` files for calendar holds.

## 3) Zero-MCP capabilities available immediately

These do not require external connectors:

- NHTSA vPIC VIN decoding.
- NHTSA recalls lookup.
- SQLite lead store.
- Off-brand dealer and days-on-lot scoring.

## 4) T3 Code settings snippet

Copy the JSON from `docs/mcp/t3-code-settings.snippet.json` into
`~/.t3/userdata/settings.json`, then restart the T3 Code client.
