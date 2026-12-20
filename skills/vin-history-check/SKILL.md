---
name: vin-history-check
description: Run free VIN decode, recalls, and history checks, capture market value benchmarks, and require approval before any paid report.
---

# Purpose

Perform low-cost due diligence on a vehicle before deeper negotiation.

## Required inputs

- VIN
- Listing URL
- Seller name and lot location when available

## Free checks

Run in this order:
1. Decode VIN with NHTSA vPIC (no MCP required)
2. Pull NHTSA recall records
3. Check dealer-provided Carfax or AutoCheck links when present
4. Check NICB VINCheck status

Record source URLs, timestamps, and outcome confidence.

## Value benchmark capture

Collect and store valuation references from at least one source, preferably more:
- CarGurus IMV
- Edmunds TMV
- Kelley Blue Book estimate

Normalize to a comparable range and annotate mileage and condition assumptions.

## Paid report gate

Never purchase or trigger paid history products automatically.
When a paid report may add value:
- Explain what is missing from free checks
- Provide expected decision impact
- Request explicit user approval before proceeding

## Output

Return a concise decision packet:
- VIN decode and trim consistency
- Active recalls
- Title or theft red flags from free checks
- Valuation range and confidence
- Recommendation: proceed, hold, or reject
