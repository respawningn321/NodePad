---
title: "Shared assembly pipeline (Plain Text only)"
status: open
labels:
  - ready-for-agent
legacy_id: "3.1"
phase: 3
depends_on:
  - "2.4"
feature: "document-assembly"
issue: 1
---

# Ticket 3.1 — Shared assembly pipeline (Plain Text only)

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Assembler **never re-parses or alters** free-form content the user typed inside a node.
- Walk starts from **active Head**; Head content itself is excluded from output (Phase 1).
- Single source of truth = project object.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Build the **shared assembly pipeline** and ship the **Plain Text** translator as the first backend:

1. Walk reachable nodes from active Head (topo-sort + Y-then-X tie-break).
2. Respect **container hierarchy** and each container’s **applyIndentation** flag.
3. Dispatch by `documentType` (only `"plain"` / `"text"` implemented fully; other types may fall back to plain with a clear comment/TODO until their tickets).
4. Module layout per Architecture Spec: `assembler.js` + `translators/plain.js`.
5. Head settings for spacing / indent size (plain) remain available (migrate existing single/double spacing).

## Acceptance criteria (from v0.1 AC §4 + plain portions)

- [ ] Shared assembly pipeline walks reachable nodes from active Head (topo-sort + Y-then-X).
- [ ] Pipeline respects container hierarchy and the indentation toggle.
- [ ] Assembler never re-parses or alters free-form content the user typed inside a node.
- [ ] Plain Text translator produces content + optional indent for children.
- [ ] Head never appears as content in the output.
- [ ] Code View updates live when the graph or active Head changes.

## Files expected to be touched

- `src/model/assembler.js` — reachability, order, dispatch
- `src/model/translators/plain.js` — **new**
- `src/model/hierarchy.js` — ordered children helper if needed
- `src/state.js` — `getCodeView` / spacing / indent settings
- `src/view/codeView.js` — display only (verify)
- `src/main.js` — wire if needed

## Do not

- Do not implement JSON, YAML, or Markdown formatting (tickets **3.2–3.4**).
- Do not implement type-specific container settings UI (ticket **3.5**).
- Do not implement validation indicators (ticket **4.4**).
- Do not mutate node content during assembly.

## Done when

Plain Text Code View correctly reflects hierarchy and indentation toggles for the active Head’s graph.
