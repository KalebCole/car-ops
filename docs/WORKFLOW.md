# Car search workflow

## Objective

Provide a repeatable, evidence-driven process from search setup through purchase decision.

## Phase 1: Onboarding

1. Capture preferences and constraints into `car-spec.md`.
2. Store reusable local defaults in optional `profile.yaml`.
3. Configure `driver-profile.local.json` with standardized coverage and deductible values.
4. Confirm email intake and calendar setup.
5. Check MCP connectivity and set up only missing tools.
6. Select automations to enable.

## Phase 2: Discovery and triage

1. Scan approved portals and normalize listings.
2. Diff against the lead store.
3. Flag new, changed, and sold-likely listings.
4. Apply listing quality and risk scoring.
5. Block outreach for listings failing trim or powertrain checks.

## Phase 3: Due diligence

1. Run free VIN decode and recall checks.
2. Check free history data paths and theft status.
3. Capture valuation benchmarks.
4. Shortlist only leads that pass consistency and risk thresholds.

## Phase 4: Cost ranking

1. Gather multi-carrier insurance quotes with standardized inputs.
2. Normalize quote outputs and compare by VIN.
3. Compute five-year TCO using the lowest valid real insurance rate.
4. Re-rank shortlist using TCO and risk notes.

## Phase 5: Dealer engagement

1. Draft inquiry for full itemized OTD.
2. Parse inbound dealer responses into structured fields.
3. Keep all negotiation in writing.
4. Draft counters and follow-ups with approval before send.

## Phase 6: Scheduling and decision

1. Propose test-drive or pickup slots.
2. Create calendar hold or `.ics` fallback after approval.
3. Use pre-visit checklist for validation.
4. Record post-visit notes and adjust rankings.
5. Close search and stop automations after final decision.

## Approval checkpoints

Explicit user approval is required for:
- Any paid report purchase
- Any personal data submission to quote forms
- Any outbound dealer or email send
- Any automation disable action at search close
