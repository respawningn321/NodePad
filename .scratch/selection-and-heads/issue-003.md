---
title: "Head visuals + New Head/New File + remove promote-to-Head"
status: done
labels: []
legacy_id: "1.2b"
phase: 1
depends_on:
  - "1.2a"
feature: "selection-and-heads"
issue: 3
---

# Ticket 1.2b — Head visuals + “New Head / New File” + remove promote-to-Head

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks, no required build step.
- Keep the dependency surface small (must run alongside local LLMs).
- Connections: source bottom → target top only. Head = bottom handle only. No side handles.
- Max one incoming edge per node. Cycles forbidden.
- Single source of truth = the project object. UI is derived from it.
- Follow Visual Design Spec v0.1 for Head variants.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Ship the **user-facing Head creation and visual language** on top of the 1.2a model:

1. **Active Head** — existing teal/cyan glow + path highlighting of reachable nodes; HEAD badge; bottom handle only.
2. **Non-active Heads** — keep Head tag/badge; otherwise look like normal nodes; **full opacity** (findable); no active cyan path glow.
3. Remove **“Set as HEAD” / promote existing node to Head**.
4. Canvas right-click offers **“New Head / New File”** (creates a Head config node).
5. **New project = empty canvas** (no auto Head).
6. Right-click on a Head offers **Set as active** (or equivalent) when not active.

## Acceptance criteria (from v0.1 AC §2)

- [x] Active Head keeps existing teal glow + path highlighting of reachable nodes.
- [x] Non-active Heads keep a Head tag but otherwise look like normal nodes (full opacity).
- [x] “Promote existing node to Head” is removed.
- [x] Canvas right-click offers “New Head / New File”.
- [x] New project starts with an empty canvas (no auto Head).
- [x] User can create multiple Heads and switch which one is active from the canvas.
- [x] Head nodes still cannot be connection targets (no top handle).

## Implementation notes

- Canvas menu: **New Head / New File** → `doCreateHead`.
- Node menu: **Set as active** only for existing non-active Heads (no promote).
- CSS: `.node.head.active-head` glow; non-active Heads full opacity, no cyan path glow.
- `doSetActiveHead` / `doSetHead` only activate `isHead` nodes.
- Local agent corruption of `state.js` restored from git before this work.

## Visual reference (Visual Design Spec §4)

| Variant | Look |
|---------|------|
| Active Head | Strong cyan glow + border, HEAD badge, bottom handle only |
| Non-active Head | Head badge, full opacity, no cyan path glow |
| Inactive non-Head | Dimmed if not reachable from active Head |

## Files expected to be touched

- `src/view/nodeView.js` — active vs non-active Head classes, badges
- `src/view/ui.js` — canvas context menu: New Head / New File; remove promote; Set as active
- `src/state.js` — `addHead` / `setActiveHead` helpers
- `src/model/node.js` — create Head node factory
- `src/main.js` — wire menu actions; new project empty
- `index.html` — CSS for non-active Head badge / states if needed

## Do not

- Do not implement Code View tabs — ticket **1.3**.
- Do not implement containers or “File Head” collapsed label — ticket **2.2**.
- Do not implement document-type picker UI beyond a sensible default (`plain`) unless trivial; full type UI comes with assembly tickets.
- Do not reintroduce promote-to-Head under another name.
- Do not change edge insert / multi-select Phase 0 behavior.

## Done when

A user can create Heads only via New Head/New File, see correct active vs non-active styling, start from an empty project, and never promote a content node to Head.
