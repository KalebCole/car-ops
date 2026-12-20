# car-ops

![car-ops banner](assets/banner.svg)

Buying a car usually means juggling dozens of dealer tabs, vague out-the-door quotes, and surprise insurance costs. `car-ops` hands that legwork to your agent in Claude Code, Cursor, Codex, or T3 Code.

It scouts listings, checks VINs and recalls, compares real insurance quotes inside a 5-year total cost of ownership (TCO) model, tracks dealer replies, preps out-the-door (OTD) offers, and schedules test drives. Your personal details stay in a gitignored local file on your machine, and nothing gets emailed, submitted, paid, or booked without your explicit approval.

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

A typical run moves through six steps:

1. Scout listings and build a shortlist.
2. Decode VINs and check open recalls.
3. Pull insurance quotes and rank candidates by 5-year TCO.
4. Send dealer outreach after your approval on each message.
5. Build and negotiate out-the-door (OTD) offers.
6. Schedule test drives and calendar holds.

## Skills (1 + 6)

| Skill | What it does |
| --- | --- |
| `car-onboarding` | Sets up your local driver profile, buying preferences, and approval defaults. |
| `car-portal-scout` | Scans listings, dealer inventory, and market data. |
| `vin-history-check` | Decodes VINs, checks recalls, and runs vehicle history checks. |
| `tco-and-insurance-ranker` | Ranks cars by 5-year TCO using real insurance quotes plus fuel and maintenance estimates. |
| `dealer-outreach-monitor` | Tracks dealer outreach, replies, and when to follow up. |
| `otd-negotiator` | Builds out-the-door negotiation bundles and pauses for your approval before sending. |
| `test-drive-scheduler` | Finds open windows, sets reminders, and coordinates test-drive calendar holds. |

## Insurance quotes and 5-year TCO

Sticker price rarely tells the whole story once insurance enters the picture. `car-ops` normalizes quotes into one comparison table and feeds the lowest real rate into your 5-year TCO model:

- Progressive adapter workflows
- Carrier-agnostic `@playwright/mcp` quoting flows for GEICO, State Farm, Liberty Mutual, USAA, Insurify, and The Zebra
- Manual and broker quotes imported alongside automated ones

## Automations

`car-ops` ships with 8 platform-agnostic automations. See `docs/automations.md` for the full list.

## MCP setup and fallbacks

Portable MCP configs are included for Claude Code, Cursor, Codex, and T3 Code. Check `docs/mcp/SETUP.md` for connector setup, environment variables, and no-connector fallback workflows.

## Privacy and approval rules

- `driver-profile.local.json` stays gitignored on your machine and is never committed. Quote flows only submit the fields you approve to carrier sites.
- Project templates contain zero hardcoded personal data.
- Facebook Marketplace workflows are off by default.
- Human approval is required before any dealer send, form submit, paid report, or calendar hold.
