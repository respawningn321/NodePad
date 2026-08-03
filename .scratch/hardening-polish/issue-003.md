---
title: "Save/load compatibility + v0 project migration"
status: done
labels: []
legacy_id: "4.3"
phase: 4
depends_on:
  - "4.2"
feature: "hardening-polish"
issue: 3
---

# Ticket 4.3 — Save/load compatibility + v0 project migration

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Project files remain human-readable, versioned JSON.
- Single source of truth = project object after load.
- Do not implement out-of-scope v0.1 features (including real multi-file folder export).

## Goal of this ticket only

1. Save/load is compatible with all v0.1 fields: `activeHeadId`, `openTabIds`, `isHead`, `documentType`, container flags, hierarchy, `applyIndentation`, `settings`, etc.
2. **v0 project files migrate cleanly**:
   - Old `headId` → that node `isHead: true`, `activeHeadId = headId`
   - `documentType` defaults to plain text
   - Nodes without container flags remain normal nodes
   - Bump `version` to `2` (or agreed v0.1 version) after migration
3. Round-trip: save v0.1 project → load → identical graph structure and settings.
4. Autosave (if present) uses the same migration path.

## Acceptance criteria (from v0.1 AC §5 + Agent Brief §8)

- [x] Save / load is compatible with new fields (document type, container flags, hierarchy, etc.).
- [x] v0 project files migrate cleanly (old `headId` becomes the active Head, `documentType` defaults to plain text).
- [x] Migrated projects open without console errors and render Heads/containers correctly.
- [x] Pretty-printed JSON remains git-friendly.

## Files expected to be touched

- `src/model/project.js` — migrate(), validate(), version
- `src/model/fileStore.js` — ensure load path calls migrate
- `src/state.js` — loadIntoState / tryRestoreAutosave
- `src/main.js` — only if load UX messages needed
- Optional: `.scratch/fixtures/` sample v0 JSON for manual test (allowed)

## Do not

- Do not invent a binary format.
- Do not require a build step or schema library.
- Do not export to real source trees.
- Do not silently drop unknown future fields if avoidable (forward-compatible passthrough preferred).

## Done when

v0 and v0.1 JSON projects load correctly; v0 files upgrade to version 2 with active Head + plain document type.

## Completion notes

- `project.js`: `isLegacyProjectData`, `migrateProject`, `normalizeProjectData`, `finalizeProject`, `PROJECT_VERSION`.
- v0: `headId` → `activeHeadId` + `isHead`, `documentType` defaults to `plain`, version → 2.
- Forward-compatible passthrough of unknown top-level and node fields on load/serialize.
- Fixture: `.scratch/fixtures/v0-sample.json`
- Verify: `node scripts/verify-assembly-4.3.mjs`
