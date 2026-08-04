---
title: "Multi-select drag-onto container parenting"
status: done
labels: []
legacy_id: "4.13"
phase: 4
depends_on:
  - "2.1"
  - "4.7"
feature: "hardening-polish"
issue: 13
---

# Ticket 4.13 — Multi-select drag-onto container parenting

**Required before rebrand (4.9).** Single-node drag-onto nesting already works; multi-select must match. Multi-select Shift-drag **out** (unparent) is **4.7**; this ticket is multi-select drag **into**.

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Single source of truth = project object (`parentId` / `children[]`, `isContainer`).
- Connection rules unchanged: bottom → top, max one incoming, no cycles, no side handles.
- Hierarchy ownership rules from Phase 2 still apply (parent owns external I/O; children chain among themselves).
- Prefer extending the existing single-node reparent path over a parallel multi-only implementation.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Make **multi-select + drag onto a target node** fully nest the selection:

1. User multi-selects one or more nodes (marquee or Ctrl/Cmd click).
2. Grabs the selection, drags so the pointer (or drop hit-test) is over a **target node that is not in the selection** (and not a descendant of a selected container), releases.
3. **Every** intentionally selected node becomes a child of that target; target becomes a container if needed.
4. Relative layout of the dragged multi-selection is preserved after nest (same group-drag delta, sensible padding inside the well).
5. Existing single-node drag-onto, edge-insert on drop, and multi-select Shift-unparent continue to work and do not regress.
6. Undo restores hierarchy + edges + positions from before the gesture.

## Acceptance criteria

- [x] Multi-select of free or already-nested nodes + drag onto a valid target nests **every** selected intentional node under that target (not only the drag anchor).
- [x] Target becomes `isContainer: true` when it was not already a container (same as single-node drag-onto).
- [x] Selected nodes that would create illegal hierarchy (e.g. nesting a node into its own descendant) are refused with a clear toast; no half-applied multi-nest.
- [x] Group-drag still moves all selected nodes (and expanded descendants of selected containers) together during the gesture.
- [x] Drop still prefers edge-insert for a **single free** intentional node when over a connection; multi-select drop onto a connection does not invent a multi-insert path in this ticket (nest is the multi goal).
- [x] After nest, child chain / external I/O rewiring matches single-node reparent policy for each nested node.
- [x] Undo restores pre-nest hierarchy, edges, and positions.
- [x] Single-node drag-onto, multi-select Shift-unparent (**4.7**), and insert-on-edge (**4.12**) still pass their prior smoke behavior.

## Implementation notes (context for agents)

- Nest path currently runs only when `onlyOneIntentional` is true on drag end; multi-select is blocked by that gate.
- Exclude the full multi-selection (and descendants of selected containers) from drop hit-test so the group cannot “nest into itself.”
- Reuse `doReparentOntoInGesture` (or a batch variant) so edge ownership and chain-append stay one code path.
- Fit/refit parent containers after the batch, not before, so children are not snapped away from the drop target mid-gesture.

## Do not

- Do not change document-type translators or assembly indentation rules.
- Do not reintroduce promote-to-Head.
- Do not implement multi-node insert onto an edge (out of scope here).
- Do not add keybinding or settings UI for nest modifiers.
- Do not pull rebrand (**4.9**) or README pack (**4.10**) work into this ticket.

## Done when

A user can multi-select several nodes, drop them onto another node, and get the same clean nest + chain behavior as single-node drag-onto — ready for rebrand.

## Comments

### Completion (4.13)

- `doReparentManyOntoInGesture` in `src/state.js` — all-or-nothing multi nest; reuses single path for length-1; defers fit until after batch.
- `src/interaction/pointer.js` — nest path no longer gated on `onlyOneIntentional`; edge-insert remains single-free only; exclude intentional + descendants from drop hit-test.
- Verify: `node scripts/verify-assembly-4.13.mjs` (plus 4.7 / 4.12 smoke).
