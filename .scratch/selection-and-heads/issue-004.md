---
title: "Code View browser-style tabs"
status: done
labels: []
legacy_id: "1.3"
phase: 1
depends_on:
  - "1.2b"
feature: "selection-and-heads"
issue: 4
---

# Ticket 1.3 — Code View browser-style tabs

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks, no required build step.
- Keep the dependency surface small (must run alongside local LLMs).
- Single source of truth = the project object (`openTabIds`, `activeHeadId`).
- Code View remains **read-only**.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Add a browser-style **tab strip** to the Code View panel for open Heads/files:

1. Project field `openTabIds: string[]` — ordered Head ids shown as tabs.
2. Setting a Head active (canvas or otherwise) **adds** it to `openTabIds` if missing and sets `activeHeadId`.
3. **Closing a tab** removes the id from `openTabIds` only — Head stays on the canvas.
4. **Clicking a tab** sets `activeHeadId` to that Head and refreshes Code View + active path styling.
5. Tab labels use Head file identity (name/title); keep simple and readable.

## Acceptance criteria (from v0.1 AC §2 Code View tabs)

- [x] Browser-style tab strip appears in Code View.
- [x] Setting a Head active adds it to the tab list.
- [x] Closing a tab only removes it from the open list; the Head stays on the canvas.
- [x] Clicking a tab switches the active Head and refreshes Code View.
- [x] Code View still shows only the active Head’s assembled reachable content (Head content itself excluded per 1.2a).
- [x] Tabs persist across save/load of the project object fields (basic round-trip; full migration polish in 4.3).

## Implementation notes

- Project field `openTabIds: string[]` on create/load/serialize.
- `doSetActiveHead` / `doCreateHead` open tabs; `closeTab` removes tab only.
- Code View tab strip in `codeView.js` with click + close handlers.

## UX notes

- Tab strip sits in the Code View header region (Visual Design Spec §2).
- If Code View is closed, activating a Head may still update `openTabIds` / `activeHeadId`; opening Code View shows current tabs.
- Closing the last tab is allowed; Code View may show empty state until another Head is activated.

## Files expected to be touched

- `src/view/codeView.js` — tab strip DOM, click/close handlers, empty states
- `src/state.js` — `openTab`, `closeTab`, `setActiveHead` coordination
- `src/model/project.js` — `openTabIds` on create/load
- `src/model/assembler.js` — no change expected beyond active Head (verify)
- `src/main.js` — wire callbacks
- `src/view/ui.js` — if “Set as active” should open tab
- `index.html` — tab strip CSS (Tokyo Night)

## Do not

- Do not make Code View editable or write back to nodes.
- Do not implement file system multi-file export.
- Do not implement containers.
- Do not add drag-reorder of tabs unless trivial; order can match `openTabIds` append order.
- Do not start Phase 2 hierarchy work.

## Done when

User can open multiple Heads as tabs, switch assembly/path with a click, and close tabs without deleting Heads.
