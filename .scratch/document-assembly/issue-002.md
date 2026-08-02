---
title: "JSON translator + {} ↔ [] quick action"
status: done
labels: []
legacy_id: "3.2"
phase: 3
depends_on:
  - "3.1"
  - "3.6"
feature: "document-assembly"
issue: 2
---

# Ticket 3.2 — JSON translator + `{}` ↔ `[]` quick action

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Never re-parse or “fix” free-form content inside a node; graph only wraps structure around titles/content.
- Document type comes from the **active Head** (`documentType: "json"`).
- Single source of truth = project object (`settings` on nodes for array vs object).
- Do not implement out-of-scope v0.1 features.

## Blocked by

- **3.1** Shared assembly pipeline (done)
- **3.6** Plain Head indent gate + Head inline document chrome (Head chrome + Plain policy must land first)

## Goal of this ticket only

1. Implement `translators/json.js` dispatched when active Head is JSON.
2. Regular node → `"title": value` style key-value emission (per Product Spec).
3. Container → `"title": { …children… }` (or array when flagged).
4. Assembler injects `{}` / `[]`, commas, and indentation.
5. Quick action on any node/container under a JSON Head: **swap `{}` ↔ `[]`** (store on `node.settings`, e.g. `jsonIsArray`).
6. Empty container emission may be stubbed if incomplete — full empty-container guarantee is ticket **4.1**, but prefer correct empty `{}`/`[]` if low cost.

## Acceptance criteria (from v0.1 AC §4)

- [x] JSON translator emits correct key-value / object / array structure with braces, commas, indentation.
- [x] Quick action to swap `{}` ↔ `[]` on any node/container under a JSON Head.
- [x] Free-form content inside a node is left alone (not re-parsed into JSON AST).
- [x] Switching a Head’s `documentType` to `json` uses this translator for Code View.

## Completion notes

- `src/model/translators/json.js` — key-value / object / array emission; free-form content left alone.
- Assembler: `buildAssemblyTree` + dispatch to `translateJson` when Head `documentType` is json.
- Quick action: context menu “Swap to array []” / “Swap to object {}” when active Head is JSON (`node.settings.jsonIsArray`).
- Document type set via Head inline chrome (3.6).
- Verify: `node scripts/verify-assembly-3.2.mjs`

## Files expected to be touched

- `src/model/translators/json.js` — **new**
- `src/model/assembler.js` — dispatch to JSON
- `src/state.js` — setDocumentType if missing; toggle json array flag
- `src/view/ui.js` — quick action menu when active Head is JSON
- `src/model/node.js` — settings defaults
- Head settings UI (minimal) to set document type to JSON if not already present

## Do not

- Do not implement YAML or Markdown translators.
- Do not implement full validation indicators (ticket **4.4**).
- Do not add a heavy JSON schema library.
- Do not write real `.json` files to disk (export out of scope).

## Done when

A JSON Head’s graph assembles readable JSON structure, and users can flip object/array via quick action.
