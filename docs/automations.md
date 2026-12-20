# Recommended automations

This document defines eight platform-agnostic automations for a car search workflow. Each automation includes trigger conditions, actions, and approval gates.

## 1) Portal scan and diff

- Trigger: scheduled interval (for example every 6 hours) on enabled portals
- Actions:
  - run listing scans on approved portals
  - normalize listing records
  - diff against lead store
  - classify as new, price changed, unchanged, or sold-likely
- Approval gate: none for scanning and classification; required if a portal workflow needs account interaction

## 2) New lead enrichment

- Trigger: new listing added to lead store
- Actions:
  - run VIN decode when VIN is present
  - pull recall and free history checks
  - collect valuation benchmark data
  - mark enrichment completeness score
- Approval gate: required before any paid history report

## 3) Insurance quotes for shortlist

- Trigger: lead moves into shortlist state
- Actions:
  - load standardized profile and coverage values
  - run multi-carrier quote collection
  - normalize quote terms and store comparison table
  - update five-year TCO inputs
- Approval gate: required before submitting personal data to carrier or aggregator forms

## 4) Dealer reply watcher

- Trigger: inbound message in configured dealer email intake
- Actions:
  - parse OTD values, fees, availability, and attachments
  - update lead state and quote completeness
  - draft suggested response
- Approval gate: required before sending any outbound response

## 5) Stale lead follow-up

- Trigger: no dealer response for 48 hours on an active negotiation or inquiry
- Actions:
  - draft concise follow-up using current negotiation context
  - include request for updated itemized OTD
  - update contact-attempt counter
- Approval gate: required before sending follow-up

## 6) Cross-shop check

- Trigger: dealer sends a new written OTD quote
- Actions:
  - compare against active competing quotes
  - check recent market listings for similar trims
  - generate leverage summary for next counter
- Approval gate: none for analysis; required before sending counter text

## 7) Pre-visit reminder

- Trigger: scheduled test drive or pickup within 24 hours
- Actions:
  - send checklist summary to user
  - include required documents and verification items
  - attach latest quote and negotiation notes
- Approval gate: optional user preference; no external send required

## 8) End of search

- Trigger: user marks a purchase decision as complete
- Actions:
  - close open leads
  - stop recurring scans and watchers
  - archive negotiation artifacts
  - generate final decision summary
- Approval gate: required before disabling active automations
