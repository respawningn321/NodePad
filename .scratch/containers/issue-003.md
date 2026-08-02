---
title: "Hierarchy rules + Apply indentation toggle"
status: done
labels: []
legacy_id: "2.3"
phase: 2
depends_on:
  - "2.2"
feature: "containers"
issue: 3
---

# Ticket 2.3 — Hierarchy rules + Apply indentation toggle

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Connection rules remain: bottom → top, max one incoming, no cycles, no side handles.
- Hierarchy rules from Product Spec: children connect among themselves at their level; **parent owns external I/O**.
- Nesting fully supported; no artificial depth limit (depth stress → Phase 4).
- Single source of truth = project object (`applyIndentation` per container, default `true`).
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Encode **structural hierarchy rules** and the per-container **Apply indentation** toggle:

1. Children only need connections among themselves at their level.
2. Parent owns external input/output (document and enforce consistent edge semantics when parenting / connecting).
3. Nesting fully supported (model + validation that does not forbid nested containers).
4. Each container has `applyIndentation` (default **on**).
5. UI to toggle “Apply indentation” on a container (context menu or settings).
6. Prepare assembler hooks so hierarchy + indent flag are available; **full plain-text indented assembly** is completed in **3.1** — this ticket must at least persist the flag and not break current Code View.

## Acceptance criteria (from v0.1 AC §3)

- [x] Children only need connections among themselves at their level; parent owns external input/output.
- [x] Nesting is fully supported.
- [x] “Apply indentation” toggle exists per container (default on).
- [x] Toggle state is stored on the node and survives save/load of the project object.

## Completion notes

**Edge ownership policy:** When a node is parented (drag-onto, Group, To File), edges that cross the new parent boundary are rewired so the parent owns external I/O — the inside endpoint is replaced with the parent id. Self-loops, Head-as-target, and max-one in/out violations drop the edge. Internal edges among children are kept.

## Implementation notes

- Clarify edge ownership when dropping a node into a container (e.g. rewire external edges to parent, or leave edges and treat hierarchy as structural only). Prefer Product Spec: parent owns external I/O — implement the simplest consistent rule and document it in the ticket’s completion notes.
- `applyIndentation: false` means pure visual group for assembly (no extra indent from this container) — enforced in 3.1.

## Files expected to be touched

- `src/model/hierarchy.js` — rules, rewiring helpers
- `src/model/edge.js` — validation interactions with containers if needed
- `src/state.js` — setApplyIndentation, parenting edge policy
- `src/view/ui.js` — toggle menu item
- `src/model/assembler.js` — read hierarchy/flag (stub OK until 3.1 finishes indent)
- `src/model/node.js` — default `applyIndentation: true`

## Do not

- Do not implement full JSON/YAML/Markdown translators.
- Do not implement Group / To File actions (ticket **2.4**).
- Do not add mini-map or sub-graph isolation.
- Do not change Phase 0 connect/insert behaviors except where hierarchy rules require it.

## Done when

Hierarchy ownership rules are consistent, nesting works, and each container has a default-on Apply indentation toggle persisted on the model.
