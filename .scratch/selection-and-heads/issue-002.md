---
title: "Head model refactor (pure config, multi-Head, activeHeadId)"
status: done
labels: []
legacy_id: "1.2a"
phase: 1
depends_on:
  - "1.1"
feature: "selection-and-heads"
issue: 2
---

# Ticket 1.2a — Head model refactor (pure config, multi-Head, `activeHeadId`)

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks, no required build step.
- Keep the dependency surface small (must run alongside local LLMs).
- Connections: source bottom → target top only. Head = bottom handle only. No side handles.
- Max one incoming edge per node. Cycles forbidden. Head remains a root (zero incoming).
- Single source of truth = the project object. UI is derived from it.
- Do not implement out-of-scope v0.1 features (AI, export, side connections, editable Code View, templates, execution).

## Goal of this ticket only

Replace the v0 single-`headId` content-Head model with the v0.1 multi-Head **data model** and assembly root:

1. Head is **pure config**: document type + structure settings + file identity — **never** contributes body/title text to assembled Code View output.
2. Multiple Heads allowed on one canvas (`isHead: true` on nodes).
3. Exactly one **active** Head at a time via `activeHeadId` (may be `null` when canvas has no Heads).
4. Reachability / active path / Code View walk start from `activeHeadId`, not a single legacy `headId`.
5. Project version path prepared for v0.1 (`version: 2` shape per Technical Architecture). Full migration polish is ticket **4.3**; this ticket must at least load current sessions without breaking the app.

## Acceptance criteria (from v0.1 AC §2 Head model + Architecture)

- [x] Head never appears in assembled Code View output (no Head title/body in output string).
- [x] Multiple Heads are supported on the canvas (data model + create path at least programmatically / via temporary API if UI is 1.2b).
- [x] Only one Head is active at a time (`activeHeadId`).
- [x] Active path highlighting uses nodes reachable from `activeHeadId`.
- [x] `documentType` exists on Head nodes (`"plain"` default for now).
- [x] New empty project can exist with `activeHeadId: null` and no auto-created Head (wire createProject; UI empty-canvas is completed in 1.2b).
- [x] Assembler / `getReachableNodes` use `activeHeadId` instead of `headId`.
- [x] Existing in-memory behavior for non-Head nodes (create, connect, collapse) still works.

## Data model changes (this ticket)

Per Technical Architecture Spec v0.1, introduce/align:

```js
// project
activeHeadId: null | string
// remove or migrate away from sole reliance on headId
// node (Head)
isHead: true
documentType: "plain" | "json" | "yaml" | "markdown"  // default "plain"
// content/title on Head may still exist in JSON for identity display but MUST NOT assemble
```

Minimal migration on load of old projects: if `headId` present and no `activeHeadId`, set `activeHeadId = headId` and mark that node `isHead: true`, `documentType: "plain"`. Deeper save/load polish → **4.3**.

## Files expected to be touched

- `src/model/project.js` — createProject, load/save shape, version
- `src/model/node.js` — Head flags; stop auto-first-node-as-Head if still present
- `src/model/edge.js` — Head-as-target rules use `isHead` / `activeHeadId` as appropriate
- `src/model/assembler.js` — exclude Head from output; reachability from `activeHeadId`
- `src/state.js` — `doSetActiveHead`, selection of active Head, new project empty
- `src/view/nodeView.js` — only if required for `isHead` flag (prefer visual polish in 1.2b)
- `src/main.js` — wire state field renames

Also touched for complete `headId` → multi-Head rename:

- `src/model/layout.js`
- `src/view/connectionLayer.js`
- `src/interaction/pointer.js`
- `src/view/codeView.js` (empty-path copy)
- `src/view/ui.js` (sidebar tip)

## Do not

- Do not implement Code View tabs (`openTabIds`) — ticket **1.3**.
- Do not implement full Head visual redesign or canvas “New Head / New File” menu — ticket **1.2b** (may leave a temporary internal way to create Heads for testing).
- Do not implement containers, hierarchy, or document translators beyond excluding Head from plain assembly.
- Do not remove promote-to-Head UI until 1.2b if that would strand the user with zero Heads mid-refactor — either keep a temporary path or ship 1.2b immediately after.
- Do not add JSON/YAML/Markdown formatting yet.

## Done when

Multi-Head data model is the source of truth, Code View output never includes Head content, and reachability follows `activeHeadId`.

## Implementation notes (completed)

- Project `version: 2`, field `activeHeadId` (legacy `headId` migrated on load).
- Nodes: `isHead`, `documentType` (default `"plain"`).
- `createNode` no longer auto-promotes first node; empty project has `activeHeadId: null`.
- Temporary multi-Head APIs: `createHeadNode` / `doCreateHead`, context menu **Set as HEAD** → `doSetHead` / `doSetActiveHead`.
- Assembler skips any `isHead` node and the `activeHeadId` root.
- Shared helper `isHeadNode(project, nodeOrId)` used by edges, layout, views, pointer.
- Deleting the active Head reassigns to another `isHead` if present, else `null`.
