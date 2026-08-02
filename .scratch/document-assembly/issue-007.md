---
title: "JSON array dual-path (leaf smart lines ≡ container children)"
status: done
labels: []
legacy_id: "3.7"
phase: 3
depends_on:
  - "3.2"
feature: "document-assembly"
issue: 7
priority: high
---

# Ticket 3.7 — JSON array dual-path (leaf smart lines ≡ container children)

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks. Zero new dependencies.
- Do not break existing plain-text, YAML, or Markdown paths.
- Do not break current JSON behavior for graphs that already work (expand only).
- Assembler never re-parses free-form value text into a JSON AST. Users type their own literals (`""`, numbers, `true`, etc.). Auto type-wrapping is **out of scope**.
- Respect Head JSON layout (`pretty` | `compact`) for how multi-element arrays are laid out.

## Blocked by

- **3.2** JSON translator (done)

## Goal of this ticket only

Port Markdown list ergonomics to **JSON arrays**:

1. **Leaf easy mode** — When a node is an array (`jsonIsArray` / array structural mode), each non-empty content line is one array element. The assembler inserts brackets and commas; the user does not type commas between lines (but if they already typed commas, do not double-insert or corrupt their text).
2. **Container structured mode** — An array container with one child per element emits the same element list.
3. **Isomorphism** — For the same ordered list of element texts, leaf mode and container mode produce **identical** Code View output (modulo only what Head pretty/compact already defines for layout).
4. Empty array stays valid (`[]`). No junk lines from empty children.

## Acceptance criteria

- [x] Under a JSON Head, leaf array mode: non-empty content lines become array elements with correct commas/brackets.
- [x] User-supplied commas inside a line (or already-present separators) are not broken or doubled into invalid JSON.
- [x] Container array with children ≡ leaf array with the same element lines in Code View (identical assembled string for equivalent content).
- [x] Head `pretty` / `compact` layout is respected for the emitted array.
- [x] Empty array / empty children emit valid empty structure, not junk.
- [x] Free-form element text is not type-coerced or quote-injected by the assembler.
- [x] Plain / YAML / Markdown assembly unchanged.
- [x] Verify script covers leaf ≡ container isomorphism + empty cases.

## Do not

- Do not implement object key-value smart lines (ticket **3.8**).
- Do not implement YAML dual-path (tickets **3.9** / **3.10**).
- Do not build always-visible structural selectors UI (ticket **3.11**).
- Do not auto-detect string vs number vs boolean types.

## Done when

Array leaf and array container paths are demoable and produce matching Code View JSON.

## Completion notes

- `src/model/translators/json.js` — leaf array splits non-empty content lines into elements; smart commas (no double-insert); container array skips empty scalar children; shared helpers `splitNonEmptyLines` / `joinSmartCommaParts` / `endsWithComma`.
- Leaf ≡ container isomorphism under pretty and compact.
- Verify: `node scripts/verify-assembly-3.7.mjs`

