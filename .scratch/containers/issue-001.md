---
title: "Container flag + drag-onto parenting + visual expansion"
status: done
labels: []
legacy_id: "2.1"
phase: 2
depends_on:
  - "1.3"
feature: "containers"
issue: 1
---

# Ticket 2.1 — Container flag + drag-onto parenting + visual expansion

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Single source of truth = project object. Hierarchy stored as `parentId` + `children[]` (Architecture Spec).
- Connection rules unchanged: bottom → top, max one incoming, no cycles, no side handles.
- Prefer capability flags (`isContainer`) over inventing many node types.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Introduce **containers as structure**:

1. Any node can be marked `isContainer: true` (right-click “Set as container” / “Make container”).
2. **Drag a node onto another** → target becomes parent container (if needed), dragged becomes child (`parentId`, `children[]`).
3. Parent **visually expands** to encompass children on canvas.
4. Normal containers get a **complementary background** treatment (not active-path cyan) per Visual Design Spec.
5. Head **may** be a container (`isHead` + `isContainer`); full “File Head” collapsed label is ticket **2.2**.

## Acceptance criteria (from v0.1 AC §3)

- [x] Any node can be marked as a container (right-click or drag-onto).
- [x] Dragging a node onto another makes the target the parent and the dragged node a child.
- [x] Parent visually expands to encompass its children.
- [x] Normal containers receive complementary background color treatment.
- [x] Head can also be a container (flag combination allowed).
- [x] Hierarchy fields persist on the node objects (`parentId`, `children`, `isContainer`).

## Implementation notes

- New module recommended: `src/model/hierarchy.js` (per Architecture Spec).
- Drop-target detection: pointer drag of a **single** node; hit-test other node bounds on mouseup (not group-drag).
- When parenting, avoid breaking connection rules silently — document chosen behavior (e.g. keep existing edges; hierarchy is orthogonal for now). Full hierarchy I/O rules in **2.3**.
- Visual expansion: update parent width/height/position or a container frame that wraps children; keep implementation simple and DOM-based.

## Files expected to be touched

- `src/model/hierarchy.js` — **new** — parent/child helpers
- `src/model/node.js` — container flags on create/update
- `src/model/project.js` — ensure fields survive save/load
- `src/state.js` — setContainer, reparent actions
- `src/interaction/pointer.js` — drop-onto-node detection
- `src/view/nodeView.js` — container chrome / expanded bounds
- `src/view/ui.js` — “Set as container” menu item
- `index.html` — container background CSS

## Do not

- Do not implement collapse/expand of containers (ticket **2.2**).
- Do not implement Apply indentation or assembly hierarchy walk (tickets **2.3**, **3.1**).
- Do not implement Group / To File (ticket **2.4**).
- Do not implement isolated sub-graph views.
- Do not change document translators.

## Done when

User can mark containers, nest by drag-onto, and see parents expand with distinct container styling.
