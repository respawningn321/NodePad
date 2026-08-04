---
title: "Ctrl/Cmd+Enter while editing creates next connected node"
status: done
labels: []
legacy_id: "4.15"
phase: 4
depends_on: []
feature: "hardening-polish"
issue: 15
---

# Ticket 4.15 — Ctrl/Cmd+Enter while editing creates next connected node

**Required before rebrand (4.9).** Independent of **4.13** and **4.14**. May reuse a create-and-connect helper from **4.14** if that lands first, but **do not block** on **4.14** — implement create + connect with existing APIs if needed.

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Connection rules unchanged: bottom → top, max one incoming, no cycles, no side handles.
- Shortcut is fixed for v0.1: **Ctrl+Enter** (Windows/Linux) / **Cmd+Enter** (macOS) while editing a node’s title or body.
- Plain **Enter** in the body must still insert a newline (or existing editor behavior) — do not steal bare Enter for create.
- Personalized keybindings and a settings UI for this shortcut are **out of scope for v0.1** (future work).
- Goal: keep authoring as frictionless as writing a normal document while staying on the keyboard.
- Single source of truth = project object.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

While the user is **typing in a node’s content** (title or body edit mode), **Ctrl+Enter** / **Cmd+Enter**:

1. Creates a **new node** below (or near) the current node, grid-snapped.
2. Wires an **edge** from the current node’s bottom to the new node’s top (current → new).
3. Stops editing the current node and starts editing the **new** node’s body so typing continues without a pointer trip.
4. If the current node already has an outgoing edge (max one out), refuse with a clear toast and do not create a half-graph.
5. If the current node is a **Head**, the edge still grows from the Head bottom into a new content node (Heads never contribute body text).
6. If the current node is a **child of a container**, the new node must join that container (same hierarchy rules as **4.14** Shift-create) and the container frame must auto-expand to fit.
7. Undo reverses create + edge (+ hierarchy) and restores prior edit/selection state reasonably.

## Shortcut (locked for v0.1)

| Context | Keys | Result |
|--------|------|--------|
| Editing node title or body | `Ctrl+Enter` / `Cmd+Enter` | Create next connected node, focus its body |
| Editing node body | `Enter` alone | Normal newline / existing contenteditable behavior |
| Not editing | `Ctrl+Enter` / `Cmd+Enter` | No-op for this feature (do not create from canvas-only focus unless it falls out cleanly — prefer edit-mode only) |

## Acceptance criteria

- [x] While editing a normal node, Ctrl/Cmd+Enter creates a new node, connects current → new, and places edit focus in the new node’s body.
- [x] Bare Enter while editing body does **not** create a node.
- [x] New node position is predictable (below current node with clear spacing, grid-snapped) and does not land completely on top of the current node.
- [x] If current node cannot accept a new outgoing edge, no node is created; user sees a toast with the reason.
- [x] Works when the edited node is nested inside a container — **required, not optional** (see Container policy below).
- [x] Works when the edited node is the active Head (creates content node under the Head via bottom edge).
- [x] Undo removes the new node, edge, and any container parenting, and leaves the graph coherent.

## Container policy (required — match 4.14)

When the edited node has a `parentId` (it is a child inside a container / File Head well):

- [x] New node gets the **same `parentId`** as the current node.
- [x] New node is added to that container’s **`children[]`** list.
- [x] Existing edge is **current → new** only (sibling chain). Do **not** rewire the new edge to the parent, and do **not** double-append via chain-tail helpers that would create a second edge.
- [x] Container **auto-fits / expands** so the new node is enclosed (use the same fit path as nest / **4.14**: `attachChild` + `fitContainerAndAncestors`, or equivalent). Nested containers must refit ancestors too.
- [x] Position the new node **below** the current node with spacing, still sensible inside the well (grid-snapped); fit may grow the frame if the new node would overflow.
- [x] When the edited node is **not** nested, the new node stays free (no accidental parent).
- [x] Prefer reusing **`doCreateAndConnectFromHandle`** (or extract a shared create-and-connect helper) so container nesting stays one code path with **4.14** — already ships nest + fit for bottom-handle create.
- [x] Existing shortcuts (Ctrl/Cmd+D duplicate, Ctrl/Cmd+Z undo, Delete, Escape exit edit) still work and are not broken by the new key path.
- [x] No settings panel or rebindable keymap for this shortcut in v0.1.

## Implementation notes (context for agents)

- `keyboard.js` currently returns early for all shortcuts when `isEditingText` — Ctrl/Cmd+Enter must be handled **before** that bail-out (or with an explicit edit-mode branch).
- Prefer **`doCreateAndConnectFromHandle(currentId, 'bottom', x, y)`** from **4.14** (already: create + edge + same-container attach + fit). Place `(x, y)` below the current node; then `startEditing` on the new node body and `onRender`.
- If building a parallel path, still must match container ACs above — silent free-node create inside a well is a bug.
- After create, call the same start-editing path used for double-click edit so focus and caret land in the body.
- Document in completion notes: container nest + auto-fit verified (manual or `scripts/verify-assembly-4.15.mjs` if added).

## Do not

- Do not implement configurable keybindings or a settings UI.
- Do not steal bare Enter for node creation.
- Do not implement Tab-as-outliner or other alternate spawn keys in this ticket.
- Do not implement Shift-release connect-create (**4.14**) here — only the keyboard path.
- Do not change multi-select nest (**4.13**).
- Do not pull rebrand (**4.9**) work here.

## Done when

A user can type in a node, hit Ctrl/Cmd+Enter, and continue typing in a newly connected node without leaving the keyboard — document-like flow for v0.1.

## Completion notes

- **State:** `doCreateNextConnectedNode(fromNodeId)` places the new node below the origin (`y + height + 40` gap, same `x`) and delegates to `doCreateAndConnectFromHandle(..., 'bottom', x, y)` for edge rules, single undo frame, body edit, and container nest + `fitContainerAndAncestors`.
- **Field path (required):** Editable nodes `stopPropagation` on keydown, so document shortcuts never see the chord while typing. Ctrl/Cmd+Enter is classified by `src/interaction/editKeys.js` (`classifyEditKeydown` / `isModEnter`) and dispatched from `applyEditable` → `onCreateNextConnected` in main (same place as Escape). Fail → `showToast(reason)`. Bare Enter unchanged.
- **Verified:** `node scripts/verify-assembly-4.15.mjs` — state create+position+edit, busy-out refuse, Head, nested container parentId/children/fit, free unparented, undo, missing node; plus field-key classification (bare Enter vs Ctrl/Cmd+Enter vs Escape) and key→state e2e.
