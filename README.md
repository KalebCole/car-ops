![car-ops banner](assets/banner.svg)

`car-ops` runs in Claude Code, Grok Build, Codex, and T3 Code, so you can keep a local-first workflow where profile data stays on your machine and every external action stays approval gated.

## Install

- **Direct plugin install:** use this repo as a standalone plugin package for Claude Code, Grok Build, Codex, and T3 Code with `skills/*/SKILL.md` and root `plugin.json` metadata. Claude Code also reads `.claude-plugin/plugin.json`.
- **MCP config files:** keep the bundled presets in `.mcp.json`, `.cursor/mcp.json` (Grok Build), `.codex/config.toml`, and `docs/mcp/t3-code-settings.snippet.json`.
- **Clone and run:** use the Quick start commands below for local execution.

## Quick start

```bash
git clone <your-repo-url>
cd car-ops
npm install

# onboarding and local profile setup
cp driver-profile.example.json driver-profile.local.json

# verify dry run and tests
node scripts/car.mjs search --dry-run
npm test
```

Keep `driver-profile.local.json` local and gitignored.

## How a run works

![car-ops workflow diagram](assets/workflow-diagram.svg)

The diagram above captures the full run flow and how the skills connect from intake through offer negotiation.

## Skills (1 + 5)

| Skill | What it does |
| --- | --- |
| `car-onboarding` | Sets up your local driver profile, buying preferences, and approval defaults. |
| `car-portal-scout` | Scans listings, dealer inventory, and market data. |
| `vin-history-check` | Decodes VINs, checks recalls, and runs vehicle history checks. |
| `tco-and-insurance-ranker` | Ranks cars by 5-year TCO using real insurance quotes plus fuel and maintenance estimates. |
| `dealer-outreach-monitor` | Tracks dealer outreach, replies, and when to follow up. |
| `otd-negotiator` | Builds out-the-door negotiation bundles and pauses for your approval before sending. |

## Insurance quotes and 5-year TCO

Sticker price rarely tells the whole story once insurance enters the picture. `car-ops` normalizes quotes into one comparison table and feeds the lowest real rate into your 5-year TCO model:

- Progressive adapter workflows
- Carrier-agnostic `@playwright/mcp` quoting flows for GEICO, State Farm, Liberty Mutual, USAA, Insurify, and The Zebra
- Manual and broker quotes imported alongside automated ones

## Automations

`car-ops` ships with 7 platform-agnostic automations. See `docs/automations.md` for the full list.

## MCP setup and fallbacks

Portable MCP configs are included for Claude Code, Grok Build, Codex, and T3 Code. Check `docs/mcp/SETUP.md` for connector setup, environment variables, and no-connector fallback workflows.

## Privacy and approval rules

- `driver-profile.local.json` stays gitignored on your machine and is never committed. Quote flows only submit the fields you approve to carrier sites.
- Project templates contain zero hardcoded personal data.
- Facebook Marketplace workflows are off by default.
- Human approval is required before any dealer send, form submit, paid report, or calendar hold.
