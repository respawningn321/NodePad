---
title: "Container auto-resize unless user resized with handle"
status: done
labels: []
legacy_id: "4.8"
phase: 4
depends_on:
  - "2.4"
feature: "hardening-polish"
issue: 8
---

# Ticket 4.8 — Container auto-resize unless user resized with handle

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Single source of truth = project object.
- Default behavior: containers **auto-fit** to children (expand/shrink as nesting layout changes).
- Once the user has used the **resize handle** to change container bounds, auto-fit must **stop overriding** that manual size (until reset).
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

Make container sizing policy explicit and correct:

1. **Default (auto):** nesting, moving children inside the well, expand/collapse of children, and Group/To File keep the container frame tightly fitted around content band + children (current auto-fit intent).
2. **Manual lock:** after the user drags the container’s resize handle, the container keeps the user-chosen width/height as a floor/ceiling policy that auto-fit does not clobber — auto-fit may still grow if children would overflow, but must not shrink below the user’s size (or must fully freeze auto-fit until Reset — pick one rule and document it in completion notes; preferred: **grow-only auto after manual resize**, full auto again after **Reset size**).
3. **Reset size** clears the manual flag and restores auto-fit (and a sensible default frame).
4. Save/load persists whether the container is under auto or manual sizing.

## Acceptance criteria

- [x] New containers and containers the user has never resized continue to auto-resize when children are added, moved, or removed.
- [x] After the user resizes a container with the corner handle, subsequent auto-fit passes do not shrink the container back to a tight fit against the user’s intent (manual size is respected).
- [x] Children that would overflow a manually sized container still cause growth (or clear overflow handling) so content is not clipped without feedback — preferred: grow-only while manual.
- [x] **Reset size** returns the container to auto-resize mode and re-fits to children.
- [x] Manual vs auto state survives save/load on the project object.
- [x] Head-containers follow the same policy as normal containers.

## Completion notes

**Sizing policy (4.8):**
- Default `manualSize: false` → full auto-fit (grow *and* shrink to children; empty → min frame).
- Resize-handle gesture sets `manualSize: true` → grow-only (never shrink below user size; still expand on overflow).
- **Reset size** clears `manualSize` and re-runs full auto-fit.
- Persisted on the project node via normalize/serialize.

## Implementation notes (context for agents)

- Today `fitContainerToChildren` always expands from a fixed top-left and often treats current width/height as a minimum, which can feel sticky after any growth and does not clearly distinguish “user used the handle” vs “auto grew.”
- A capability flag on the node (e.g. `manualSize: true` / `autoSize: false`) set only from the resize-handle gesture is the intended seam; **Reset size** clears it.
- Avoid coupling this to multi-select unparent (4.7); no dependency required either way.

## Do not

- Do not remove the resize handle.
- Do not auto-resize free (non-container) nodes.
- Do not change hierarchy parenting, assembly, or document translators.
- Do not require a settings panel for this — handle + Reset size is enough.

## Done when

Containers hug their children by default, and a user who has pulled the resize handle keeps control of bounds until they Reset size.

## Comments

- Captured from Phase 2 container UX follow-up: auto-resize should be the default; manual handle expansion locks out aggressive auto-shrink until reset.
