# NodeCode
Agent Brief & Instructions — Version 0.1
Read this first before writing any code
## 1. Purpose of this Brief
This document tells you how to use the v0.1 specification set and what constraints you must respect while implementing NodeCode v0.1. It supersedes the v0 Agent Brief.
## 2. Documents You Must Read (in this order)
Product Spec v0.1 — What to build, goals, model changes, assembly rules, and what is explicitly out of scope.
Implementation Priority v0.1 — Exact phase order. Follow this sequence. Early phases deliver usable value on the existing editor.
Technical Architecture Spec v0.1 — Data model, module structure, algorithms, and extension points.
Visual Design Spec v0.1 — Exact look of nodes, containers, Heads, edges, multi-select, and UI chrome.
Acceptance Criteria v0.1 — Definition of Done. v0.1 is complete only when every item is true.
The original v0 documents remain useful as historical baseline and algorithmic reference, but they contain obsolete Head, single-file, and visual assumptions. Prefer the v0.1 set above for all decisions.
## 3. Hard Constraints (Do Not Violate)
Plain JavaScript only. No TypeScript, no React, no React Flow, no other large UI frameworks, no required build step for core logic.
Keep the dependency surface small. NodeCode must run comfortably alongside local LLMs on modest hardware (target: 12 GB VRAM class machines). Prefer native browser APIs and lightweight vanilla JS.
Connection handles: Head node = bottom handle only. All other nodes = top + bottom handles only. Zero side handles under any circumstances.
Connections always go source bottom → target top.
A node may have at most one incoming edge. Cycles are forbidden.
Single source of truth = the project object. All UI is derived from it. Mutations go through small helper functions.
Do not implement features listed as out of scope in the Product Spec (AI agents, side connections, real file export, editable Code View write-back, templates, execution, true isolated sub-graph views, language-specific formatting beyond indentation).
## 4. Core Model Changes from v0 (Critical)
These are the non-negotiable shifts an agent must internalize:
Head is pure config. It no longer contributes content to the assembled output. It holds document type, structure settings, and file identity only.
Multiple Heads are allowed. Each Head = one file. Only one Head is active at a time. Code View shows only the active Head’s reachable graph.
New project starts empty (no auto-created Head).
Promote-to-Head is removed. Use “New Head / New File” from the canvas right-click menu, or “To File” on a multi-selection.
Containers provide visual grouping + structural indentation. Any node can become a container. Nesting is fully supported. Parent owns external I/O; children only need connections among themselves at their level.
Document type is set on the Head (Plain Text | JSON | YAML | Markdown) and drives the assembly translators.
## 5. Recommended Implementation Order
Follow the phases in Implementation Priority v0.1 exactly. Summary:
Phase 0 — Immediate Polish: Scissor-icon disconnect, multi-select foundation (Ctrl+click + marquee), two-node quick-connect. Then multi-node chain connect.
Phase 1 — Selection Actions & Head Redesign: Multi-select right-click actions, Head model refactor (pure config, multi-Head, active/non-active), Code View tabs.
Phase 2 — Containers & Hierarchy: Container flag/creation, visual expansion + collapse, hierarchy rules, Group / To File actions.
Phase 3 — Document-Type Assembly Engine: Shared pipeline + translators for Plain Text, JSON, YAML, Markdown + type-specific container settings.
Phase 4 — Hardening & Polish: Edge cases, visual polish, performance, save/load compatibility, basic validation indicators.
## 6. Definition of Done
v0.1 is complete when every item in the Acceptance Criteria v0.1 document is satisfied. Do not expand scope beyond that list.
## 7. Working Style
Prefer small, readable modules over large files.
Keep the project object as the single source of truth.
When in doubt about visuals, follow the Visual Design Spec exactly.
When in doubt about behavior or structure, follow the Technical Architecture Spec and Product Spec.
After any mutation, recompute reachability / active path and refresh the relevant views.
Preserve existing v0 behavior that is not explicitly changed (pan/zoom, collapse, basic create/delete/duplicate, etc.).
## 8. Migration Note for Saved Projects
v0 project files (version: 1) must load cleanly. On load:
Treat the old headId as the single active Head.
Default documentType to "plain" (or "text").
Nodes without container flags remain normal nodes.
Bump version to 2 (or the v0.1 version) after successful migration.
— End of Agent Brief v0.1 —