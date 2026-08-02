---
title: "Markdown translator + heading/list/blockquote actions"
status: open
labels:
  - ready-for-agent
legacy_id: "3.4"
phase: 3
depends_on:
  - "3.3"
feature: "document-assembly"
issue: 4
---

# Ticket 3.4 — Markdown translator + heading/list/blockquote actions

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Never re-parse free-form node content.
- Regular node → content as-is; container title drives structure (heading / list / blockquote).
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

1. Implement `translators/markdown.js` for `documentType: "markdown"`.
2. Container title → heading or list item; children nest underneath.
3. Quick actions under a Markdown Head:
   - Heading level (H1–H6)
   - List type (unordered / ordered)
   - Blockquote
4. Store choices on `node.settings` (e.g. `mdHeadingLevel`, `mdListType`, `mdBlockquote`).

## Acceptance criteria (from v0.1 AC §4)

- [ ] Markdown translator treats container titles as headings or list items; children nest.
- [ ] Quick actions for heading level, list type, blockquote under Markdown.
- [ ] Regular nodes emit content as-is.
- [ ] Free-form content is never rewritten by the assembler.

## Files expected to be touched

- `src/model/translators/markdown.js` — **new**
- `src/model/assembler.js` — dispatch
- `src/view/ui.js` — markdown quick actions / settings entries
- `src/state.js` — settings mutators
- `src/model/node.js` — defaults

## Do not

- Do not implement a full Markdown preview renderer (Code View stays plain text assembly).
- Do not implement type-specific settings panel polish beyond quick actions (ticket **3.5** may consolidate UI).
- Do not add syntax-highlighting libraries.
- Do not export `.md` files to disk.

## Done when

Markdown Heads produce sensible nested markdown from containers/nodes, with heading/list/blockquote controls.
