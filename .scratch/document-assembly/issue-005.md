---
title: "Type-specific container settings UI"
status: open
labels:
  - ready-for-agent
legacy_id: "3.5"
phase: 3
depends_on:
  - "3.4"
feature: "document-assembly"
issue: 5
---

# Ticket 3.5 — Type-specific container settings UI

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Settings panel shows **only** controls relevant to the **active Head’s document type**.
- Smart defaults: users should rarely need to open settings.
- Single source of truth = `node.settings` + Head structure fields on the project/node.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Unify and clean up the **type-specific settings UI** for containers (and Heads where appropriate):

1. Settings entry point on a container (gear or context menu “Settings”).
2. Panel/menu contents depend on active document type:
   - Plain: indent/spacing related (if not only on Head)
   - JSON: object vs array (and any other JSON-only flags)
   - YAML: mapping vs sequence
   - Markdown: heading level, list type, blockquote
3. Apply indentation toggle remains available for containers (from 2.3).
4. Head-level document type selector is easy to find (Head settings).

## Acceptance criteria (from v0.1 AC §4)

- [ ] Type-specific container settings UI shows only controls relevant to the active document type.
- [ ] Smart defaults keep the common case free of configuration.
- [ ] Changing a setting updates Code View live for the active Head.
- [ ] Irrelevant controls for other document types are hidden (not merely disabled in a cluttered list).

## Files expected to be touched

- `src/view/ui.js` — settings popover / menu filtering
- `src/view/nodeView.js` — settings button affordance if needed
- `src/state.js` — settings setters
- `src/view/codeView.js` — only if Head-level type control lives there (prefer not)
- `index.html` — popover styles

## Do not

- Do not invent new document types beyond plain/json/yaml/markdown.
- Do not build a generic property inspector framework.
- Do not start Phase 4 hardening tickets inside this one.
- Do not add npm UI libraries.

## Done when

Opening settings on a container shows a small, type-filtered control set with sensible defaults, and Code View reflects changes immediately.
