---
title: "Visual polish: Head vs container vs normal states"
status: done
labels: []
legacy_id: "4.5"
phase: 4
depends_on:
  - "4.4"
feature: "hardening-polish"
issue: 5
---

# Ticket 4.5 — Visual polish: Head vs container vs normal states

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Follow Visual Design Spec v0.1 exactly for variants.
- Tokyo Night palette unchanged.
- Multi-select outline must coexist with active-path cyan.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Complete the **visual polish pass** so all node states are clearly distinguishable:

1. Active Head / active Head-container  
2. Non-active Head (badge, full opacity, no path glow)  
3. Active normal node  
4. Inactive / non-reachable node  
5. Normal container (complementary background, expanded/collapsed)  
6. Multi-select highlight vs active path  
7. Edge active/inactive + scissor hover (regression check only)

## Acceptance criteria (from v0.1 AC §5 + Visual Design Spec)

- [x] Visual polish pass completed on Head vs container vs normal node states.
- [x] Active path remains the dominant canvas language (cyan).
- [x] Non-active Heads remain findable (full opacity + Head tag).
- [x] Containers remain distinct from active-path teal.
- [x] Multi-select highlight does not fight active-path cyan.
- [x] Collapsed File Head label remains correct (from 2.2).

## Files expected to be touched

- `index.html` — CSS tokens / state classes
- `src/view/nodeView.js` — class assignment matrix
- `src/view/connectionLayer.js` — only if edge polish regressions
- `src/view/codeView.js` — tab/header polish if needed for consistency

## Do not

- Do not redesign the product shell from scratch.
- Do not change interaction logic except for CSS class bugs.
- Do not introduce icon font packages or design systems.
- Do not start performance work beyond trivial paint fixes (ticket **4.6**).

## Done when

A side-by-side canvas with mixed Heads, containers, active path, inactive nodes, and multi-select matches Visual Design Spec v0.1.

## Completion notes

- Extracted pure `getNodeVisualClasses` class matrix (ticket 4.5 / VDS §4).
- Multi-select uses Tokyo Night **blue** outline only — no longer overwrites active-path cyan `box-shadow`.
- Compound states re-assert path glow when `.selected` + `.active` / `.active-head`.
- Active Head badge: bold white; non-active Head badge: cyan; File Head: purple.
- Inactive non-Heads: muted border/text; Heads never dim.
- Expanded containers keep cyan frame when on path.
- Verify: `node scripts/verify-assembly-4.5.mjs`
