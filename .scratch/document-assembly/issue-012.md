---
title: "YAML always-visible structural selectors"
status: done
labels: []
legacy_id: "3.12"
phase: 3
depends_on:
  - "3.9"
  - "3.10"
feature: "document-assembly"
issue: 12
priority: high
---

# Ticket 3.12 — YAML always-visible structural selectors

## Hard Constraints

- Plain JavaScript only. Zero new dependencies.
- Selectors only appear when the **active Head** document type is YAML.
- Same UX weight as Markdown title/content and JSON structural selectors.
- Smart defaults; no dependency on settings-panel polish.

## Blocked by

- **3.9** YAML sequence dual-path
- **3.10** YAML mapping dual-path

## Goal of this ticket only

Add always-visible structural selectors on nodes under a YAML Head:

1. **Mapping vs Sequence** (and scalar/plain if useful).
2. Wire to the same flags dual-path assembly uses.
3. Live Code View updates.
4. Right-click secondary or cleanly superseded.

## Acceptance criteria

- [x] Under a YAML Head, non-Head nodes show lightweight inline selectors for mapping vs sequence (and scalar if included).
- [x] Selectors hidden when active Head is not YAML.
- [x] Choosing sequence enables dual-path from **3.9**; mapping enables dual-path from **3.10**.
- [x] Code View updates live on change.
- [x] Right-click path still works or is cleanly superseded without dead UI.
- [x] Plain / JSON / Markdown chrome unchanged.
- [x] No new dependencies.

## Do not

- Do not implement JSON selectors (**3.11**).
- Do not finish residual settings-panel cleanup (**3.5**).
- Do not add type auto-detection UI.

## Done when

YAML structure can be chosen with Markdown-like on-node controls without right-click.

## Completion notes

- `nodeView.js`: `buildYamlStructureRow` — Mapping / Sequence select when active Head is YAML.
- Wired to `setYamlIsSequence` (same flag as dual-path + right-click).
- Verify: `node scripts/verify-assembly-3.12.mjs`

