---
name: test-drive-scheduler
description: Propose drive or pickup time options, draft scheduling requests, and prepare calendar holds and visit checklists after approval.
---

# Purpose

Coordinate test drives and pickup logistics with minimal back-and-forth.

## Scheduling flow

1. Propose candidate slots based on user availability and dealer hours.
2. Draft dealer scheduling requests for user review.
3. After approval, create either:
   - Google Calendar hold
   - `.ics` fallback file

Do not finalize booking communications without explicit approval.

## Pre-visit checklist

Include a pre-visit checklist covering:
- Trim and options confirmation
- Exterior and interior condition review
- Mechanical and warning-light checks
- Tire condition and brake feel
- Feature verification against must-have list

## Documents checklist

Include required and recommended documents:
- Driver license
- Insurance proof
- Financing pre-approval if applicable
- Trade-in documents if applicable
- Quote printouts and prior OTD correspondence

## Output

Return:
- Proposed slot set
- Draft outreach message
- Calendar hold plan
- Visit checklist and documents checklist
