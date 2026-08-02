---
title: "Type-specific settings cleanup (JSON/YAML/Markdown chrome parity)"
status: done
labels: []
legacy_id: "3.5"
phase: 3
depends_on:
  - "3.11"
  - "3.12"
  - "3.4"
feature: "document-assembly"
issue: 5
priority: high
---

# Ticket 3.5 — Type-specific settings cleanup (JSON/YAML/Markdown chrome parity)

> **Rewritten** from the original “type-specific container settings UI” ticket. High-frequency structure choices now live on always-visible selectors (**3.11** / **3.12** and Markdown chrome). This ticket is the **required** cleanup before document-assembly feature completion: one coherent, non-duplicated settings story.

## Hard Constraints

- Plain JavaScript only. Zero new dependencies.
- Settings show **only** controls relevant to the **active Head’s** document type.
- Do not re-introduce right-click-only as the primary path for object/array or mapping/sequence (those are on-node selectors).
- Do not break plain / JSON / YAML / Markdown assembly or dual-path isomorphism from **3.7–3.10**.
- Smart defaults: users should rarely need the residual settings surface.

## Blocked by

- **3.4** Markdown translator + dual-path lists (done; on-node title/content/container types already exist)
- **3.11** JSON always-visible structural selectors
- **3.12** YAML always-visible structural selectors

## Goal of this ticket only

Unify residual type-specific settings after dual-path + on-node selectors land:

1. **No duplicate controls** — Object/array, mapping/sequence, Markdown list/title modes are not also the main job of a cluttered settings panel.
2. **Residual controls only** where still needed, filtered by active document type, e.g.:
   - Plain: spacing / indent help if not solely on Head chrome
   - JSON: Head pretty vs compact (if not already only on Head), other low-frequency flags
   - YAML: indent size if needed beyond Head chrome
   - Markdown: only leftovers not already on the node
   - Apply indentation (containers) remains available
3. Head document-type picker stays easy to find (existing Head chrome).
4. Confirm Code View still updates live for residual settings.

## Acceptance criteria

- [x] Under each document type, the UI does not present two competing primary controls for the same structural flag (selectors vs settings).
- [x] Residual settings (if any) show only controls relevant to the active Head document type.
- [x] Changing residual settings updates Code View live.
- [x] Dual-path isomorphism from **3.7–3.10** still holds after UI cleanup.
- [x] Apply indentation remains reachable for containers.
- [x] Zero new dependencies; plain/JSON/YAML/Markdown paths still work.

## Do not

- Do not invent new document types.
- Do not build a generic property inspector framework.
- Do not start Phase 4 hardening tickets inside this one.
- Do not remove dual-path assembly behavior.

## Done when

Document-assembly structure UX is consistent: Markdown / JSON / YAML all use lightweight on-node structure controls; leftover settings are type-filtered and non-duplicative. **This ticket is required before document-assembly feature completion.**

## Completion notes

- `residualHeadControls(documentType)` in `assembler.js` — pure map of residual Head flags per type (no structure flags).
- Head gear menu type-filtered: plain (spacing + first-line indent + size), JSON (layout + indent), YAML (indent), Markdown (structure-on-nodes note only).
- Head right-click spacing only for Plain Heads; JSON/YAML swaps secondary and hidden on Heads.
- Apply indentation still on container right-click.
- Verify: `node scripts/verify-assembly-3.5.mjs`
