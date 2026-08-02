---
title: "Performance with moderately large graphs"
status: open
labels:
  - ready-for-agent
legacy_id: "4.6"
phase: 4
depends_on:
  - "4.5"
feature: "hardening-polish"
issue: 6
---

# Ticket 4.6 — Performance with moderately large graphs

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Must stay comfortable alongside local LLMs on modest hardware.
- Prefer targeted updates over full DOM thrash; no premature micro-optimizations that reduce clarity.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Ensure performance remains **acceptable with moderately large graphs**:

1. Define a practical target (suggested): ~100–200 nodes, ~100–200 edges — pan/zoom, select, drag, and Code View refresh remain usable (no multi-second freezes).
2. Profile hot paths: full `renderAll`, edge SVG rebuild, assembler on every keystroke.
3. Apply **low-risk** fixes only as needed, for example:
   - Debounce Code View assembly while typing
   - Avoid full node DOM rebuild when only selection styles change (already partially present)
   - Avoid O(n²) hierarchy walks where easy wins exist
4. Document results in the ticket completion notes (what was measured, what changed).

## Acceptance criteria (from v0.1 AC §5)

- [ ] Performance remains acceptable with moderately large graphs.
- [ ] App remains responsive for pan, zoom, multi-select, and basic edits at the chosen scale.
- [ ] No new heavy dependencies introduced for performance.

## Files expected to be touched

- `src/main.js` — render scheduling / debounce
- `src/view/nodeView.js` — selective updates if needed
- `src/view/connectionLayer.js` — edge render costs
- `src/model/assembler.js` — avoid redundant work
- `src/state.js` — scheduleAutosave / update coalescing
- Optional: `.scratch/perf-notes.md` with findings

## Do not

- Do not rewrite the app into a virtualized canvas framework.
- Do not add React/React Flow for perf.
- Do not optimize for thousands of nodes if it harms readability of the core path.
- Do not expand feature scope under the guise of performance.

## Done when

Manual stress with a moderately large graph feels acceptable, and any changes are justified in notes. With this ticket closed, **v0.1 Phase 4 is complete** pending full AC checklist review.
