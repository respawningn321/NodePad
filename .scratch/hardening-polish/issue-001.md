---
title: "Empty containers + pre-structured content"
status: open
labels:
  - ready-for-agent
legacy_id: "4.1"
phase: 4
depends_on:
  - "3.5"
feature: "hardening-polish"
issue: 1
---

# Ticket 4.1 — Empty containers + pre-structured content

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Assembler never re-parses or alters free-form node content.
- Single source of truth = project object.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Harden two Product Spec edge cases across all document types:

1. **Empty containers** still emit the key/title with empty structure so the outline remains visible (`{}` / `[]` / YAML empty / Markdown heading with no children, as appropriate).
2. **Pre-structured content** inside a node (user typed full JSON/YAML/Markdown by hand) is left **completely alone** — graph only adds structure around it, never rewrites the body.

## Acceptance criteria (from v0.1 AC §5)

- [ ] Empty containers still emit the key/title with empty structure so the outline remains visible.
- [ ] Pre-structured content inside a node is left completely alone.
- [ ] Verified for Plain Text, JSON, YAML, and Markdown translators.

## Files expected to be touched

- `src/model/translators/plain.js`
- `src/model/translators/json.js`
- `src/model/translators/yaml.js`
- `src/model/translators/markdown.js`
- `src/model/assembler.js` — only if dispatch/order issues surface
- Manual test notes under `.scratch/` optional

## Do not

- Do not add auto-formatters or pretty-printers that rewrite user bodies.
- Do not implement validation UI (ticket **4.4**).
- Do not change hierarchy parenting rules unless a bug blocks empty-container emission.

## Done when

Empty containers still show in the assembled outline, and hand-typed structured bodies pass through unchanged for all four document types.
