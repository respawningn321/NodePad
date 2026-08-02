# Issue tracker: Local Markdown

Issues and specs (you may know a spec as a PRD) for this repo live as markdown files in `.scratch/`.

## Conventions

- One feature per directory: `.scratch/<feature-slug>/` (kebab-case)
- Implementation issues are one file per ticket: `.scratch/<feature-slug>/issue-NNN.md` where `NNN` is zero-padded (`issue-001.md`, …)
- Optional feature-level notes or specs may sit alongside issues in that directory; product reference docs that are **not** issues live under `.scratch/v0.1-reference/`
- Queue index and execution order: `.scratch/README.md`
- Triage / work state is recorded in YAML front-matter:
  - `status`: `open` | `in-progress` | `done` | `wontfix`
  - `labels`: strings from `triage-labels.md` (e.g. `ready-for-agent`)
- Optional fields used by this repo’s v0.1 queue: `legacy_id`, `phase`, `depends_on`, `feature`, `issue`
- Comments and conversation history append under a `## Comments` heading at the bottom of the file when needed

### Current v0.1 feature areas

| Directory | Phase |
|-----------|--------|
| `selection-and-heads/` | Phase 1 |
| `containers/` | Phase 2 |
| `document-assembly/` | Phase 3 |
| `hardening-polish/` | Phase 4 |

See `.scratch/README.md` for the full ordered queue and legacy ID map (e.g. `1.2a` → path).

### Example front-matter

```yaml
---
title: "Short title"
status: open
labels:
  - ready-for-agent
legacy_id: "1.2b"
phase: 1
depends_on:
  - "1.2a"
feature: "selection-and-heads"
issue: 3
---
```

## When a skill says "publish to the issue tracker"

Create a new `issue-NNN.md` under the appropriate `.scratch/<feature-slug>/` directory (creating the directory if needed). Number sequentially within that feature. Prefer the front-matter shape above so triage and implement skills can read status/labels.

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or a legacy id (e.g. `1.2b`) resolvable via `.scratch/README.md`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a file with one **child** file per ticket.

- **Map**: `.scratch/<effort>/map.md` — the Notes / Decisions-so-far / Fog body.
- **Child ticket**: `.scratch/<effort>/issue-NNN.md` (or `issues/NN-<slug>.md` if an effort uses that layout), with the question in the body. A `Type:` line or front-matter field may record the ticket type (`research` / `prototype` / `grilling` / `task`); status records `claimed` / `resolved` (or the issue `status` field above for implementation work).
- **Blocking**: a `Blocked by:` / `depends_on` line near the top. A ticket is unblocked when every dependency is resolved/`done`.
- **Frontier**: scan the effort’s issues for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim**: set status to claimed/`in-progress` and save before any work.
- **Resolve**: append the answer under an `## Answer` heading when applicable, set status to resolved/`done`, then append a context pointer (gist + link) to the map’s Decisions-so-far in `map.md` if a map exists.
