---
name: tco-and-insurance-ranker
description: Compare multi-carrier insurance quotes and compute five-year total cost of ownership using standardized profile inputs and explicit approval gates.
---

# Purpose

Rank shortlisted vehicles by real ownership cost, not listing price alone.

## Data sources

Use:
- `driver-profile.local.json` for consistent quoting inputs
- Progressive adapter at `insurance/adapters/progressive/`
- Browser automation via `@playwright/mcp` for carrier and aggregator flows
- Manual or broker quotes when automation cannot complete

## Carrier scope

Do not limit to one carrier.
Include available quotes from:
- GEICO
- State Farm
- Liberty Mutual
- USAA
- Insurify
- The Zebra
- Progressive adapter output

## Execution rules

- Reuse the same coverage limits and deductibles across all carriers
- Pause only for captcha or verification steps
- Resume immediately after user completes the blocker
- Timestamp each quote and capture term details

## Personal data gate

Before submitting personal data in any quote flow:
- Show target site and data fields involved
- Request explicit approval
- Proceed only after approval

## Comparison output

For each VIN, produce one combined quote table with:
- Carrier
- Premium term and normalized monthly equivalent
- Coverage and deductible confirmation
- Notable exclusions or assumptions
- Quote freshness timestamp

## Five-year TCO

Compute five-year TCO per VIN using:
- Purchase price target
- Optional financing cost when buyer is financing, including interest and loan fees over the selected term
- Taxes and fees estimate
- Fuel or charging estimate
- Maintenance and tire estimate
- Insurance using the lowest valid real quote
- Registration and expected depreciation estimate

Sort by TCO and include sensitivity notes.
