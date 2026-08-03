---
title: "Deep nesting, type switching, orphan dimming"
status: done
labels: []
legacy_id: "4.2"
phase: 4
depends_on:
  - "4.1"
feature: "hardening-polish"
issue: 2
---

# Ticket 4.2 — Deep nesting, type switching, orphan dimming

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- No artificial nesting depth limit.
- Orphans (not reachable from any Head / active path rules per AC) stay dimmed and never appear in Code View.
- Switching document type preserves node content.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Verify and fix cross-cutting structural behaviors:

1. **Deep nesting** applies hierarchy + translator rules recursively with no hard depth cap.
2. **Orphan nodes** not on the active Head’s reachable path stay dimmed and never appear in Code View.
3. **Switching document type** on a Head re-interprets the same graph under the new translator; content is preserved.
4. Mixed per-child settings (e.g. object vs array children) each follow their own settings.

## Acceptance criteria (from v0.1 AC §5)

- [x] Deep nesting applies the same rules recursively with no artificial depth limit.
- [x] Orphan nodes (not reachable from any Head / not on active path as specified) stay dimmed and never appear in Code View.
- [x] Switching document type on a Head re-interprets the existing graph under the new rules; content is preserved.

## Files expected to be touched

- `src/model/assembler.js`
- `src/model/translators/*`
- `src/view/nodeView.js` — orphan/inactive styling verification
- `src/state.js` — setDocumentType preserves content
- `src/model/hierarchy.js` — recursive walks if buggy

## Do not

- Do not add depth warnings as hard blockers.
- Do not implement save/load migration (ticket **4.3**).
- Do not implement validation indicators (ticket **4.4**).
- Do not change multi-select or Phase 0 connect behavior.

## Done when

Deep nests assemble correctly, orphans never leak into Code View, and type switches only change assembly rules, not stored content.

## Completion notes

- Verified depth-12 JSON / depth-8 YAML nesting; `getHierarchyDepth` has no cap.
- Orphans excluded from `getReachableNodes` / `assemble`; multi-child unlinked siblings stay out of Code View.
- `setDocumentType` only changes Head `documentType`; content snapshot unchanged across plain→json→yaml→markdown→plain.
- Mixed object/array children follow per-node `jsonIsArray`.
- `isNodeInactiveStyle` shared helper; nodeView uses it for dimming (Heads never dimmed).
- Verify: `node scripts/verify-assembly-4.2.mjs`
