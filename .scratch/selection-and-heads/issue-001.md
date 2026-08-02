---
title: "Multi-select right-click actions"
status: done
labels: []
legacy_id: "1.1"
phase: 1
depends_on:
  - "0.4"
feature: "selection-and-heads"
issue: 1
---

# Ticket 1.1 — Multi-select right-click actions

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks, no required build step.
- Keep the dependency surface small (must run alongside local LLMs).
- Connections: source bottom → target top only. Head = bottom handle only. No side handles.
- Max one incoming edge per node. Cycles forbidden.
- Single source of truth = the project object. UI is derived from it.
- Do not implement out-of-scope v0.1 features (AI, export, side connections, editable Code View, templates, execution).

## Goal of this ticket only

Ensure multi-select has complete, reliable **right-click bulk actions** required by Phase 1 acceptance:

1. **Disconnect selection from any outside edges** — remove only edges that cross the selection boundary (one endpoint in selection, one out). Keep edges fully inside the selection.
2. **Delete selection** — delete all selected nodes and their incident edges.
3. **Duplicate selection** — preferred as required: duplicate every selected node, preserve relative layout, select the copies.

Some of this may already exist from Phase 0 polish. This ticket is **complete only when** the acceptance criteria below are verified end-to-end and any gaps/bugs are fixed (including correct labels and menu visibility for multi-select).

## Acceptance criteria (from v0.1 AC §2)

- [x] Disconnect selection from any outside edges works.
- [x] Delete selection works for one or many selected nodes.
- [x] Duplicate selection works (required preference: treat as required, not optional).
- [x] Actions appear on the node context menu when the current selection is non-empty.
- [x] Disconnect does **not** remove edges that are entirely inside the selection.
- [x] Undo restores pre-action graph state for each of these actions.

## Implementation notes

- `doDeleteSelected` / `doDuplicateSelected` / `doDisconnectSelection` accept optional id list (menu-captured selection via `window._contextSelectedIds`).
- Shared `resolveSelectionIds` validates ids against the live project.
- Context menu labels show multi-select counts; disconnect/dup/delete always visible when menu opens on a node.
- `onDuplicate` / `onDelete` use captured selection (same pattern as disconnect).
- Verified with Node behavioral suite: external disconnect keeps internals, bulk delete/dup, undo restore (34/34).

## Context / notes

- Phase 0 already provides multi-select, marquee, quick-connect, and chain connect.
- Click-vs-drag multi-select UX (click collapses selection; drag moves group) should remain intact.
- Prefer reusing existing `doDisconnectSelection` / `doDeleteSelected` / `doDuplicateSelected` paths; fix, do not rewrite.

## Files expected to be touched

- `src/view/ui.js` — context menu items, labels, visibility by selection count
- `src/state.js` — bulk delete / duplicate / disconnect if gaps remain
- `src/main.js` — wire handlers; use selection captured at menu open
- `src/interaction/pointer.js` — only if selection handoff to menu is wrong
- `src/model/node.js` / `src/model/edge.js` — only if bulk ops need model helpers

## Do not

- Do not implement Head multi-file model, containers, Group, or To File (later tickets).
- Do not change document types or the assembler.
- Do not add auto-arrange.
- Do not redesign the entire context menu beyond these three actions.
- Do not introduce frameworks or new npm dependencies.

## Done when

All acceptance checkboxes above are true and a short manual smoke test (select 3 connected nodes → disconnect external / duplicate / delete) passes.
