# NodePad 0.3-test release notes

**Date:** 2026-09-09  
**Audience:** friends / testers — **not** a public 0.3 launch

This file stamps what master actually ships in the 0.3-test friends drop. User-facing how-to lives in the root [README](README.md). The **0.2 stamp** from 2026-08-17 is preserved at the bottom of this file and is not rewritten.

License: [MIT](LICENSE).

---

## What 0.3-test is

A visual structuring tool. The graph is the plan; the Active Head assembles into a normal document (Plain Text, JSON, YAML, Markdown, or **Code**). Launch on **port 5513**. Zero-dep daily path.

Shipped for friends / testers and a **mail-room** loop (structure + Plans + Package View send/review):

- One-step launch on **5513**, disk save status, Undo/Redo chrome, accurate toasts, shortcuts list
- **Heads** + document types including **Code** (JavaScript / HTML / CSS / Python)
- **Document View** with slot editing, **Export document**, and **Copy document**
- **Plan Nodes** on a hidden-by-default Context layer (**never** in Document View / Export / Copy document)
- Attach Plans to document nodes; link Plans to each other; Plan containers
- **Packages** + **Package View**: preview, Copy/Download, **Paste reply**, **Accept / Reject / Resend**
- **Optional live Send** (Ollama-compatible or Frontier) on the same Package text; copy/paste always works
- Sidebar **Tidy** (document nodes only; Plans stay put)
- **Flow ports** on Group containers (dual-axis document path)
- **PCB routing** (app setting, default **off**)
- Container wells (Group / File); File path stays sealed
- Projects as `.nodepad` (Open still accepts `.json`); Save As; recents; secrets stay in app settings

Empty-state onboarding is enough. A tracked sample `.nodepad` is **not** in this drop.

---

## What 0.3-test is not

These are **out of this friends drop**. They are not forgotten work.

| Deferred / parked | Destination | Owner |
|-------------------|-------------|--------|
| Tracked sample `.nodepad` | this drop skipped | Tyler |
| Public launch / marketing | post-0.3-test | product |
| MCP | later | product |
| Codebase → graph | later | product |
| Branches + CSV / table view | later | product |
| Folder node | parked (0.1.5 #04) | product |
| Plan-container polish beyond what shipped | later | product |
| Whole-Head, whole-project, or active-path packages | later | product |
| V2 Job package outbound | future Job direction only; master format stays | product |
| Auto-stop launch server when the tab closes | 0.1.5 #01 (deferred) | human |
| Full 0.3 stamp vs Decisions §15 | `.scratch/0.3.0-harden-release/` | maintainer |

**Live Send is optional and shipped.** Copy-paste is the default. There is still **no MCP**. API keys never go in the project file.

---

## Project format (schema notes)

On-disk `version` is **3**. Code keeps `PROJECT_VERSION = 3` (do not revert to 2). v2 files load as 3 with safe defaults. Unknown keys round-trip.

| Field | Default when missing | Meaning |
|-------|----------------------|---------|
| `project.contextLayerVisible` | `false` | Show plans, persisted per project |
| `node.layer` | `"document"` | `"context"` = Plan Node |
| `edge.layer` | `"document"` | `"context"` for attach/link |
| `edge.role` | `"path"` | `"attach"` (Plan → document) or `"link"` (Plan ↔ Plan) |
| Head `documentType: "code"` + language | javascript | Code Head |
| `sidePanel` | hidden (migrates `codeViewOpen`) | Document View / Package View |
| Per-node last package / last reply / pending review | absent | mail-room memory |
| Project transport kind / model / base URL | none | **no API keys** |

**Compatibility**

- v2 project files open; Plans stay hidden until the user shows them or creates a Plan.
- Pre-v0.1 files (`headId`, missing version) still migrate (`activeHeadId` + `isHead`) and land on version 3.
- Browser autosave is separate from disk Save and uses the same load path.
- App settings (Frontier API key, PCB, always-show Flow ports, recents) are **not** in the project file.

Implementation: `src/model/project.js` (`PROJECT_VERSION = 3`).

---

## 0.3-test may be called when

| Criterion | This drop |
|-----------|-----------|
| Friends can clone, run starters on 5513, and trust the README | Docs aligned in this freeze |
| Docs say 0.3-test + schema 3; package section matches live headings including Linked Plans (secondary) | README |
| MIT LICENSE exists; README points at it | [LICENSE](LICENSE) |
| Tag `v0.3-test` on the freeze commit | human (after live smoke) |
| Plan never appears in Document View / Export / Copy document | shipped invariant; smoke still due |
| No new features and no V2 package format in the freeze | docs + LICENSE + version strings only |

This is **not** the public 0.3 launch and **not** the Decisions §15 stamp.

---

# NodePad 0.2 release notes (historical stamp)

**Date:** 2026-08-17

This section is the recorded **0.2** stamp. It is preserved as written so 0.2 history is not falsified. Current truth for friends is the **0.3-test** section above (optional live Send **does** exist now; on-disk version is **3**).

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
