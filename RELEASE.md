# NodePad 0.2 release notes

**Date:** 2026-08-17

This file is the recorded 0.2 stamp: what shipped, what did not, how the on-disk project format changed, and how the release-level success criteria were reviewed.

User-facing how-to lives in the root [README](README.md).

---

## What 0.2 is

A personal visual structuring tool. The graph is the plan; the Active Head assembles into a normal document (Plain Text, JSON, YAML, or Markdown).

Shipped for daily use and a **mail-room** demo (structure + Plans + pasteable package):

- One-step launch, disk save status, Undo/Redo chrome, accurate toasts, shortcuts list
- **Export document** and **Copy document** of the assembled Document View
- **Plan Nodes** on a hidden-by-default Context layer (never in Document View)
- Attach Plans to document nodes; link Plans to each other
- **Copy package** / **Download package** — selection-scoped plain text for pasting into a chat
- Empty-state first-run card, Settings panel, Frame-to-fit

There is **no** live agent, model, HTTP, or MCP send. A package is a file you copy or download.

---

## What 0.2 is not

These are **out of 0.2** unless a later grill reopens them. They are not forgotten work.

| Deferred / cut | Destination | Owner |
|----------------|-------------|--------|
| Live “Send to agent” / model / MCP hook | 0.3+ | product (re-grill before design) |
| Per–document-type agent package schemas | 0.3+ | product |
| Dependency / interface mapping UX | 0.3+ | product |
| Codebase → graph | post-0.2 | product |
| Branches + multi-export | out of 0.2 | product |
| CSV + table view | out of 0.2 | product |
| Multi-Head / Folder node | out of 0.2; type table locked; `.scratch/0.1.5-test-buffer/issues/04-folder-container.md` | product (parked) |
| Plan containers on the Context layer + collapse-cleanliness | 0.3+ (`.scratch/0.3-plan-containers/`) | product (re-grill) |
| Whole-Head, whole-project, or active-path package modes | out of 0.2 (re-grill to reopen) | product |
| Plan↔Plan cluster expansion in package text | out of 0.2 | product |
| Auto-stop launch server when the tab closes | 0.1.5 #01 (deferred) | human (design + launcher policy) |
| Show titles preference (and assembly implications) | 0.1.5 #02 (deferred; design first) | human (grill / design) |
| Group containers vs document path identity | 0.1.5 #03 (resolved) | — |
| Document View visual polish, edit-in-viewer, line numbers, node density, deeper validation, package viewer, focused plan inspection, color-palette lift | 0.1.5+ candidate backlog | product / test-driven |
| Nested child edge reconnects to container bottom | absorbed by 0.1.5 #03 (sealed File; no path to File bottom while nested) | — |
| Published license file | not a 0.2 product gate | maintainer |

The 0.1.5 polish buffer is **optional**. None of those items are required to call this 0.2.

---

## Project format (schema notes)

On-disk `version` stays **2** (the late v0.1 multi-Head schema). 0.2 did **not** bump the number. New fields are additive and load with safe defaults.

| Field | Default when missing | Meaning |
|-------|----------------------|---------|
| `project.contextLayerVisible` | `false` | Show plans, persisted per project |
| `node.layer` | `"document"` | `"context"` = Plan Node |
| `edge.layer` | `"document"` | `"context"` for attach/link |
| `edge.role` | `"path"` | `"attach"` (Plan → document) or `"link"` (Plan ↔ Plan) |

Unknown future `layer` / `role` values are kept but treated as non-document, so they stay out of Active path and Document View.

**Compatibility**

- v0.1 version-2 project files open as before; Plans stay hidden until the user shows them or creates a Plan.
- Pre-v0.1 files (`headId`, missing version) still migrate to version 2 (`activeHeadId` + `isHead`).
- Browser autosave is separate from disk Save and uses the same load path.

Implementation: `src/model/project.js` (`PROJECT_VERSION = 2`) and `src/model/layers.js`.

---

## Decisions §7 review

**0.2 may be declared when** all of the following hold. Reviewed 2026-08-17 against the shipped app.

| Criterion | Result | Evidence |
|-----------|--------|----------|
| Context foundation (Plans, layers, attach/link, hide/show, detach) is complete and stable | **Met** | Plans stay off Document View; save/load keeps layer fields; Show plans persists; delete document detaches Plans. |
| Packages are plain text, selection-scoped, Head-goal-aware, attachment-only for plans, copy + download | **Met** | Context menu **Copy package** / **Download package**. No live send. |
| Document View never shows Plans | **Met** | Assembly and Active path walk document path only. Export/copy use the same text. |
| Daily reliability (launch, disk save status, undo/redo, toasts, shortcuts) is trustworthy for personal use | **Met** | One-step launch, top-bar disk status, Undo/Redo chrome, shortcuts list. |
| Documents can leave the app (export) and basic onboarding/settings/zoom exist or an explicit cut is recorded | **Met** | **Export document** + **Copy document**. Empty state, Settings, Frame shipped — not cut. |
| No live agent integration is required | **Met** | No send endpoint, no MCP, no model hook. README and this file state copy/download only. |

**Gaps that do not block §7**

| Gap | Owner |
|-----|--------|
| Optional 0.1.5: #01–#02 deferred; #03 resolved; #04 Folder parked | human / agent |
| Plan containers + collapse cleanliness parked for 0.3 | product |
| License file not published | maintainer |

No §7 item is unmet. **0.2 is declared.**
