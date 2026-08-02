---
title: "YAML translator + mapping ↔ sequence"
status: done
labels: []
legacy_id: "3.3"
phase: 3
depends_on:
  - "3.2"
feature: "document-assembly"
issue: 3
---

# Ticket 3.3 — YAML translator + mapping ↔ sequence

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Never re-parse free-form node content.
- Significant whitespace must be correct for nested structure.
- No heavy YAML libraries required unless clearly justified (prefer hand-rolled emission matching Product Spec).
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

1. Implement `translators/yaml.js` for `documentType: "yaml"`.
2. Parallel rules to JSON under YAML conventions (`title: value`, nested children).
3. Quick action: **mapping ↔ sequence** (store on `node.settings`, e.g. `yamlIsSequence`).
4. Indentation driven by hierarchy + `applyIndentation`.

## Acceptance criteria (from v0.1 AC §4)

- [x] YAML translator follows parallel rules with correct significant whitespace.
- [x] Quick action to swap mapping ↔ sequence under YAML.
- [x] Free-form content inside a node is left alone.
- [x] Active Head with `documentType: "yaml"` uses this translator in Code View.

## Completion notes

- `src/model/translators/yaml.js` — mapping / sequence emission with indent; free-form content left alone.
- Assembler dispatches `translateYaml` when Head `documentType` is yaml/yml.
- Quick action: context menu “Swap to sequence” / “Swap to mapping” when active Head is YAML (`node.settings.yamlIsSequence`).
- Head chrome: indent size + stub for mapping↔sequence.
- Verify: `node scripts/verify-assembly-3.3.mjs`

## Files expected to be touched

- `src/model/translators/yaml.js` — **new**
- `src/model/assembler.js` — dispatch
- `src/view/ui.js` — quick action when YAML Head active
- `src/state.js` — toggle sequence flag; document type
- `src/model/node.js` — settings defaults

## Do not

- Do not implement Markdown translator (ticket **3.4**).
- Do not implement validation indicators (ticket **4.4**).
- Do not export `.yaml` files to the filesystem.
- Do not require npm packages unless absolutely necessary and documented.

## Done when

YAML Heads assemble correct nested YAML text with mapping/sequence quick action.
