# car-ops

![car-ops banner](assets/banner.svg)

`car-ops` is a shareable, privacy-first car-buying agent toolkit that runs across Claude Code, Cursor, Codex, and T3 Code.

It helps with discovery, VIN and recall checks, dealer outreach, negotiation prep, scheduling, and total-cost ranking with insurance and ownership signals.

## Quick Start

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

`driver-profile.local.json` should stay gitignored and local-only.

## Skill Map (1 + 6)

| Skill | Purpose |
| --- | --- |
| `car-onboarding` | Initializes local profile, preferences, and approval defaults. |
| `car-portal-scout` | Scans listings, dealer inventory, and market signals. |
| `vin-history-check` | Runs VIN decode, recalls, and report workflow checks. |
| `tco-and-insurance-ranker` | Compares 5-year TCO with insurance, fuel, and maintenance assumptions. |
| `dealer-outreach-monitor` | Coordinates outreach cadence, reply tracking, and follow-up timing. |
| `otd-negotiator` | Builds out-the-door negotiation bundles and approval-gated send steps. |
| `test-drive-scheduler` | Handles scheduling windows, reminders, and calendar coordination. |

## Insurance and TCO Focus

`car-ops` supports multi-carrier quote normalization through:

- Progressive adapter workflows.
- Carrier-agnostic `@playwright/mcp` quoting flows for GEICO, State Farm, Liberty Mutual, USAA, Insurify, and The Zebra.
- Manual and broker quote ingestion into one comparison table.
- Selection of the lowest real-world rate in the 5-year TCO model.

## Workflow

![car-ops workflow diagram](assets/workflow-diagram.svg)

A typical run:

1. Scout inventory and shortlist candidates.
2. Validate VIN and recall status.
3. Pull insurance quotes and 5-year TCO.
4. Run dealer outreach with approvals.
5. Negotiate OTD terms.
6. Schedule test drives and holds.

## Platform-Agnostic Automations

`car-ops` includes 8 platform-agnostic automations.

See `docs/automations.md` for the full automation catalog.

## MCP Configs and Fallbacks

Portable MCP configuration files are included for Claude Code, Cursor, Codex, and T3 Code.

See `docs/mcp/SETUP.md` for connector setup, env variables, and no-connector fallback workflows.

## Privacy and Approval Guarantees

- Local driver profiles remain gitignored and are never committed.
- No hardcoded personal data is committed in project templates.
- Facebook Marketplace workflows are off by default.
- Human approval is required before dealer sends, form submits, paid reports, and calendar holds.
