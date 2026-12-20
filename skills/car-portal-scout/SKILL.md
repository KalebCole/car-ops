---
name: car-portal-scout
description: Scan approved listings portals, diff against the lead store, flag listing state changes, and gate outreach on listing verification checks.
---

# Purpose

Continuously discover and classify listings that match the active search profile.

## Portal scope

Supported sources:
- Cars.com
- CarMax
- Carvana
- AutoTrader
- AutoTempest
- Dealer websites

Facebook Marketplace is off by default. Enable only if user explicitly opts in.

## Scanning workflow

1. Load active criteria from `car-spec.md` and optional `profile.yaml`.
2. Scan only user-approved portals.
3. Normalize listing fields: VIN if present, stock number, seller, price, mileage, location, and listing URL.
4. Diff normalized listings against the SQLite lead store.

## Diff outcomes

Classify each listing as:
- New listing
- Price dropped
- Price increased
- Unchanged
- Possibly sold after 2 consecutive missed scans

Track first-seen date and most recent seen date to compute days on lot proxy when available.

## Scoring and risk flags

For each candidate, compute and store:
- Off-brand dealer risk signal
- Days on lot score
- Price change momentum
- Completeness score for listing data

## Pre-outreach verification gate

Before any dealer outreach, enforce checks:
- Trim verification
- Powertrain verification

If either check fails or is unknown, mark listing as blocked-for-outreach and request manual review.

## Output

Produce a prioritized shortlist with:
- Newly found candidates
- Actionable price drops
- Sold-likely removals
- Verification-blocked entries
