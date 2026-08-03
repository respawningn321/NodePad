---
title: "Restore insert node onto connection by drag"
status: done
labels: []
legacy_id: "4.12"
phase: 4
depends_on: []
feature: "hardening-polish"
issue: 12
---

# Ticket 4.12 — Restore insert node onto connection by drag

**Required before rebrand (4.9).** Independent of 4.11.

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Insert and sever remain **different** outcomes: drop-to-insert must not only delete the edge.
- Head cannot be inserted mid-chain (existing rule).
- Node used for insert must be free of existing input/output edges (existing rule).
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Restore **drag a free node onto an existing connection and drop** so the chain becomes **A → node → B** (insert), with clear success feedback. **Sever** (scissor / click on edge) stays available and must not be the only interaction left on edges.

1. User drags a free (unconnected) node over a connection; target edge highlights when insert is available.
2. On drop, edge A→B is replaced by A→node and node→B; relative positions remain sensible.
3. Invalid cases show a clear reason (already connected, Head, edge not found) and do **not** silently only sever the connection.
4. Works for normal node chains and for sibling edges inside containers where insert already applied.

## Acceptance criteria

- [x] Drag free node onto a connection mid-segment → drop **inserts** the node: A→B becomes A→node→B.
- [x] Original A→B edge is gone; both new edges exist and respect max-one-incoming / no-cycle rules.
- [x] Edge highlight for insert target appears while hovering a valid edge during the drag (when insert is possible).
- [x] Scissor / click disconnect still **only severs** the edge (no accidental insert).
- [x] Drop that fails validation does not leave a half-broken graph (no orphaned single edge delete as the sole outcome of a failed insert).
- [x] Insert works at least for: two normal nodes on the active path; two siblings inside a container.
- [x] Toast or equivalent feedback on success (“Inserted into connection” or equivalent); failure reason when refused.
- [x] Undo restores pre-insert edges and positions when the insert was committed as an undoable gesture.

## Do not

- Do not remove scissor disconnect.
- Do not force insert when the dragged node already has connections (unless product already supports that path — default is free-node only).
- Do not change container-chain reachability after disconnect (ticket **4.11**).
- Do not add heavy dependencies.

## Done when

A user can put a free node between two connected nodes by dropping onto the edge, and can still sever connections without insert.

## Completion notes

- **Hit-test bug:** Insert used only the **cursor** within ~22px of the cubic. Grabbing a node by the title bar leaves the pointer far from the mid-segment while the **body** covers the edge — insert never fired. Fixed via `findEdgeNearNode` / `insertHitSamplesForNode` (body band + cursor, larger threshold).
- **Nest bug:** `doInsertNodeOnEdge` treated any container source as nest parent (`src.isContainer → src.id`), so inserting on external container→container reparented into the source and **rewired** the new edges. Nest only for true siblings (shared `parentId`) or parent→child edges.
- **Highlight:** `renderEdges` rebuilds SVG every drag frame; re-apply `edge-insert-target` after rebuild.
- Scissor / `doDeleteEdge` unchanged (sever only). Failed insert leaves edges intact. Toast + gesture undo unchanged.
- Verify: `node scripts/verify-assembly-4.12.mjs`

## Comments

- Reported: drag-between-edge is broken — user cannot put a node between nodes; only sever connection is available. Must ship before rebrand.
