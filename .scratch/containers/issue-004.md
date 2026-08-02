---
title: "Multi-select Group + To File"
status: done
labels: []
legacy_id: "2.4"
phase: 2
depends_on:
  - "2.3"
feature: "containers"
issue: 4
---

# Ticket 2.4 — Multi-select → Group + To File

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Builds on multi-select (Phase 0) and Head/container model (Phase 1–2).
- “To File” creates a **new Head container**, not promote-to-Head.
- Single source of truth = project object.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Multi-select structure actions:

1. **Group** — wrap the current selection in a **normal container** (new or target container node that parents the selection).
2. **To File** — wrap the selection in a **new Head container** (new file), set it active (and open a Code View tab per 1.3 behavior).
3. Both actions appear on the multi-select context menu when selection count ≥ 1 (or ≥ 2 if wrapping a single node is undesirable — prefer ≥ 1 for Group flexibility; document choice).

Optional later (not required here): auto-arrange selection into a clean connection line (Implementation Priority notes it can be later).

## Acceptance criteria (from v0.1 AC §3)

- [x] Multi-select → “Group” wraps selection in a normal container.
- [x] Multi-select → “To File” wraps selection in a new Head container.
- [x] After To File, the new Head is a Head (`isHead`) and container (`isContainer`) as appropriate.
- [x] Selection’s relative layout is preserved inside the new parent (reasonable bounding box / padding).
- [x] Undo restores pre-wrap graph.

## Completion notes

Group / To File available for selection count ≥ 1 (single-node wrap allowed for flexibility).

## Files expected to be touched

- `src/state.js` — `groupSelection`, `selectionToFile`
- `src/model/hierarchy.js` — wrap helpers
- `src/model/node.js` — create container / Head-container
- `src/view/ui.js` — menu items Group / To File
- `src/main.js` — wire actions; activate new Head + tab
- `src/view/nodeView.js` — only if wrap requires immediate layout pass

## Do not

- Do not reintroduce promote-to-Head.
- Do not implement auto-arrange unless it falls out naturally; leave explicit auto-arrange for a future ticket if non-trivial.
- Do not implement document-type translators.
- Do not export real files to disk folders.

## Done when

User can multi-select nodes and wrap them with Group or To File, producing correct container / Head-container structure.
