---
title: "Container collapse/expand + File Head label"
status: open
labels:
  - ready-for-agent
legacy_id: "2.2"
phase: 2
depends_on:
  - "2.1"
feature: "containers"
issue: 2
---

# Ticket 2.2 — Collapse/expand + “File Head” label

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Collapse is **in-place** only — not a separate isolated sub-graph view (out of scope).
- Single source of truth = project object (`collapsed` on container / Head-container).
- Visual Design Spec: collapsed container keeps header visible; children hidden; handles stay meaningful.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

1. **Containers are collapsible** with simple in-place expand/collapse (reuse or extend existing node collapse affordance).
2. When collapsed: hide body + children; header remains fully visible.
3. **Head container** collapsed state shows **“File Head”** label (badge text) for easy identification.
4. Expanding restores child visibility and parent visual bounds (from 2.1).

## Acceptance criteria (from v0.1 AC §3)

- [ ] Containers are collapsible (simple in-place expand/collapse).
- [ ] Head can also be a container; collapsed state shows “File Head” label.
- [ ] Collapsed container header remains fully visible.
- [ ] Children are not interactive/visible on canvas while parent is collapsed (still exist in model).
- [ ] Expand restores previous structural view without losing parent/child links.

## Files expected to be touched

- `src/view/nodeView.js` — collapsed container rendering; File Head badge
- `src/model/hierarchy.js` — helpers for visible descendants, collapse side-effects if needed
- `src/state.js` — toggle collapse for containers
- `src/model/layout.js` — only if expand/collapse push logic must account for children
- `index.html` — File Head badge styles

## Do not

- Do not build true isolated sub-graph navigation or separate canvas views.
- Do not implement Apply indentation toggle (ticket **2.3**).
- Do not implement Group / To File (ticket **2.4**).
- Do not change assembly output yet (beyond whatever 1.x already does).

## Done when

Containers collapse/expand in place, and collapsed Head-containers read as “File Head”.
