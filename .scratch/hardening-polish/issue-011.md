---
title: "Container-chain disconnect drops active path"
status: open
labels:
  - ready-for-agent
legacy_id: "4.11"
phase: 4
depends_on:
  - "4.2"
feature: "hardening-polish"
issue: 11
---

# Ticket 4.11 — Container-chain disconnect drops active path

**Required before rebrand (4.9).** Independent of 4.12.

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Active path remains the set of nodes reachable by edges from the **active Head** (plus existing container child rules).
- Cutting an edge must not leave a “ghost” active path: no cyan path highlight and no Code View content for nodes that are no longer reachable from the active Head.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

When the user **cuts a connection between two containers** on the active path (scissor / click disconnect or any equivalent edge delete), the **downstream** container and its nested children must **leave the active path**:

1. Downstream nodes dim as inactive (non-Heads); they are no longer on the active Head’s path.
2. Code View for the active Head no longer includes that downstream subtree.
3. Upstream path (active Head through the cut’s source side) stays active and correctly highlighted.
4. Reconnecting the same (or a valid new) edge restores reachability and path styling as before.

## Acceptance criteria

- [ ] After cutting an edge **container A → container B** where A was reachable from the active Head, B and B’s nested children are **not** reachable from the active Head.
- [ ] Canvas: downstream nodes lose active-path cyan; inactive styling applies (Heads still never dim).
- [ ] Code View output for the active Head no longer includes content from the disconnected downstream subtree.
- [ ] Upstream nodes (Head … A) remain active and assembled.
- [ ] Same correct drop-off applies when the cut is scissor/click disconnect or any other edge-delete entry point that removes that edge.
- [ ] Reconnect A→B (or Head→B when valid) restores active path + Code View for B’s connected content.
- [ ] Verify with a small automated fixture (reachability + assemble) and a manual canvas check.

## Do not

- Do not redesign container parenting or hierarchy rules.
- Do not change insert-on-edge behavior (ticket **4.12**).
- Do not change multi-select unparent (ticket **4.7**) except if a shared disconnect bug is unavoidable.
- Do not add heavy dependencies.

## Done when

Cutting a container→container edge cleanly disconnects the downstream side from the active Head’s path and Code View; no stuck “still active” children.

## Comments

- Reported: connection between two containers is cut, but nodes under the downstream side stay active and stay tied to the Head visually/assembly-wise; they must properly leave the active path.
