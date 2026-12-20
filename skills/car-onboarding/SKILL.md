---
name: car-onboarding
description: Collect buyer preferences, set local profile files, check connected MCP tools, and confirm automation setup before handing off to car-portal-scout.
---

# Purpose

Start a new car search with structured preferences, local profile data, account setup, and automation choices.

## Inputs to collect

Capture and confirm:
- Budget range, down payment range, and financing preference
- Body styles, seating, cargo, drivetrain, and fuel or powertrain constraints
- Must-have and nice-to-have features
- New vs used preference and max mileage or age
- Search radius and acceptable travel distance
- Preferred retailers and retailers to avoid
- Timeline and urgency

## Files to write

Write only local gitignored artifacts:
- `car-spec.md` with buyer requirements and ranking criteria
- Optional `profile.yaml` for reusable search defaults
- `driver-profile.local.json` for quoting-safe insurance inputs

When writing `driver-profile.local.json`, include:
- Coverage limits and deductibles to be reused identically across all carriers
- List of insurers and aggregators to shop
- Bundle preference for renters or home insurance

If `driver-profile.local.json` exists, ask whether to update in place or keep as is.

## Account and inbox setup

Walk through setup and verify:
- Email intake strategy: plus alias like `+cars` or a dedicated Gmail label
- Calendar destination for reminders and holds
- Foldering or tagging strategy for dealer communication

## MCP readiness check

Detect connected MCP tools and only set up what is missing.
- If a required MCP is missing, point to `docs/mcp/SETUP.md`
- Do not repeat setup for already-connected tools
- Confirm readiness state before continuing

## Automation selection

Present the 7 recommended automations from `docs/automations.md` and ask the user which to enable now.
Record each choice and any approval preferences.

## Handoff rule

Before handoff, summarize:
- Files created or updated
- MCP tools already connected and any still missing
- Automations enabled and disabled
- Open questions

Ask for explicit confirmation, then hand off to `car-portal-scout`.
