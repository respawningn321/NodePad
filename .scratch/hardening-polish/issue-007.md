---
title: "Multi-select Shift-drag unparent from containers"
status: open
labels:
  - ready-for-agent
legacy_id: "4.7"
phase: 4
depends_on:
  - "2.4"
feature: "hardening-polish"
issue: 7
---

# Ticket 4.7 — Multi-select Shift-drag unparent from containers

**Required before v0.1 publish.** Single-node Shift-drag unparent already works; multi-select must match.

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Single source of truth = project object (`parentId` / `children[]`).
- Preserve existing single-node flow: **Shift → grab → drag outside container bounds → release → unparent**.
- Unparent must still disconnect from the old container family and bridge remaining sibling chains (same rules as single-node unparent).
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Make **multi-select + Shift-drag out of a container** fully work end-to-end:

1. User multi-selects one or more nested children (same or different containers as product rules allow).
2. Holds **Shift**, grabs the selection, drags so the selection is **outside** the relevant parent bounds, releases.
3. All selected nested nodes unparent; edges to the old container family are cleared; leftover sibling chains rejoin where possible.
4. Relative layout of the dragged multi-selection is preserved after unparent (same group-drag delta).
5. Undo restores pre-unparent hierarchy and edges.

## Acceptance criteria

- [ ] Multi-select of nested nodes + Shift-drag outside parent bounds unparents **every** selected nested node in the drag set (not only the primary/anchor).
- [ ] Nodes that were not nested are unaffected by the unparent path (still normal group move).
- [ ] After unparent, no selected node remains connected by edges to its former container family (parent + remaining children), matching single-node unparent policy.
- [ ] Remaining children inside the container stay correctly chained where a mid-chain member left (bridge behavior).
- [ ] Group-drag still moves all selected nodes (and expanded descendants of selected containers) together during the gesture.
- [ ] Drop still respects: no accidental re-nest into the same parent on release when the intent was unparent.
- [ ] Undo restores hierarchy + edges + positions from before the gesture.
- [ ] Right-click **Remove from container** on a multi-selection continues to work for all selected children (parity check).

## Implementation notes (context for agents)

- Single-node path lives in pointer drag end (`shiftUnparentIntent` / `doUnparentIfOutsideInGesture`) and only runs when `onlyOneIntentional`.
- Multi-select currently expands drag ids for container descendants; unparent must apply to **selected nested roots**, not silently unparent unintended expanded descendants unless they were selected.
- Fit-to-container must not run before unparent checks (same bug class as single-node: skip fit until after detach).
- Outside-bounds test should consider the selection as a group (e.g. selection center / all anchors / pointer outside parent) so partial overlap does not strand half the selection.

## Files expected to be touched

- `src/interaction/pointer.js` — multi-select Shift-unparent on mouseup
- `src/state.js` — batch unparent API if needed
- `src/model/hierarchy.js` / `src/model/edge.js` — only if batch disconnect/bridge needs a shared helper
- Manual verify on canvas with 2–3 nested siblings

## Do not

- Do not change document-type translators or assembly indentation rules.
- Do not reintroduce promote-to-Head.
- Do not require Ctrl for unparent (Shift-only, same as single-node).
- Do not expand into multi-container “extract to new parent” unless it falls out of the same unparent batch.

## Done when

A user can multi-select nested children, Shift-drag them outside the container, release, and get the same clean unparent + edge cleanup behavior as single-node — ready for v0.1 publish.

## Comments

- Captured from Phase 2 container follow-up (2026-08): single-node Shift-drag unparent works; multi-select path deferred to hardening-polish as **must ship before v0.1**.
