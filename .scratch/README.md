# NodeCode — local issue tracker (`.scratch/`)

Layout follows [`docs/agents/issue-tracker.md`](../docs/agents/issue-tracker.md):

```
.scratch/
├── <feature-name>/          # kebab-case feature area
│   ├── issue-001.md
│   ├── issue-002.md
│   └── ...
├── v0.1-reference/          # product specs (not issues)
└── README.md                # this file
```

**Statuses:** `open` | `in-progress` | `done` | `wontfix`  
**Labels:** see [`docs/agents/triage-labels.md`](../docs/agents/triage-labels.md)

Each issue front-matter includes: `title`, `status`, `labels`, plus project fields (`legacy_id`, `phase`, `depends_on`, `feature`, `issue`).

---

## Execution order (v0.1)

Work **top-to-bottom**. Do not skip phases. Phase 0 (`0.1`–`0.4`) is complete and committed (no issue files).

### `selection-and-heads` (Phase 1)

| Order | File | Legacy | Title | Status |
|------:|------|--------|-------|--------|
| 1 | [issue-001.md](./selection-and-heads/issue-001.md) | 1.1 | Multi-select right-click actions | **done** |
| 2 | [issue-002.md](./selection-and-heads/issue-002.md) | 1.2a | Head model refactor | **done** |
| 3 | [issue-003.md](./selection-and-heads/issue-003.md) | 1.2b | Head visuals + New Head/New File | **done** |
| 4 | [issue-004.md](./selection-and-heads/issue-004.md) | 1.3 | Code View browser-style tabs | **done** |

### `containers` (Phase 2)

| Order | File | Legacy | Title | Status |
|------:|------|--------|-------|--------|
| 5 | [issue-001.md](./containers/issue-001.md) | 2.1 | Container flag + parenting | **done** |
| 6 | [issue-002.md](./containers/issue-002.md) | 2.2 | Collapse/expand + File Head | **done** |
| 7 | [issue-003.md](./containers/issue-003.md) | 2.3 | Hierarchy rules + indentation | **done** |
| 8 | [issue-004.md](./containers/issue-004.md) | 2.4 | Group + To File | **done** |

### `document-assembly` (Phase 3)

| Order | File | Legacy | Title | Status |
|------:|------|--------|-------|--------|
| 9 | [issue-001.md](./document-assembly/issue-001.md) | 3.1 | Shared assembly pipeline | **done** |
| 10 | [issue-006.md](./document-assembly/issue-006.md) | 3.6 | Plain Head indent gate + Head inline document chrome | **done** |
| 11 | [issue-002.md](./document-assembly/issue-002.md) | 3.2 | JSON translator | **done** |
| 12 | [issue-003.md](./document-assembly/issue-003.md) | 3.3 | YAML translator | **done** |
| 13 | [issue-004.md](./document-assembly/issue-004.md) | 3.4 | Markdown translator | **done** |
| 14 | [issue-007.md](./document-assembly/issue-007.md) | 3.7 | JSON array dual-path (leaf ≡ container) | **done** |
| 15 | [issue-008.md](./document-assembly/issue-008.md) | 3.8 | JSON object dual-path (title=key, content values) | **done** |
| 16 | [issue-009.md](./document-assembly/issue-009.md) | 3.9 | YAML sequence dual-path (leaf ≡ container) | **done** |
| 17 | [issue-010.md](./document-assembly/issue-010.md) | 3.10 | YAML mapping dual-path (title=key, content values) | **done** |
| 18 | [issue-011.md](./document-assembly/issue-011.md) | 3.11 | JSON always-visible structural selectors | **done** |
| 19 | [issue-012.md](./document-assembly/issue-012.md) | 3.12 | YAML always-visible structural selectors | **done** |
| 20 | [issue-005.md](./document-assembly/issue-005.md) | 3.5 | Type-specific settings cleanup (chrome parity) | **done** |

### `hardening-polish` (Phase 4)

| Order | File | Legacy | Title | Status |
|------:|------|--------|-------|--------|
| 21 | [issue-001.md](./hardening-polish/issue-001.md) | 4.1 | Empty containers + pre-structured | **done** |
| 22 | [issue-002.md](./hardening-polish/issue-002.md) | 4.2 | Deep nesting, type switch, orphans | **done** |
| 23 | [issue-003.md](./hardening-polish/issue-003.md) | 4.3 | Save/load + v0 migration | **done** |
| 24 | [issue-004.md](./hardening-polish/issue-004.md) | 4.4 | Validation indicators | **done** |
| 25 | [issue-005.md](./hardening-polish/issue-005.md) | 4.5 | Visual polish node states | **done** |
| 26 | [issue-006.md](./hardening-polish/issue-006.md) | 4.6 | Performance moderate graphs | **done** |
| 27 | [issue-007.md](./hardening-polish/issue-007.md) | 4.7 | Multi-select Shift-drag unparent | **done** |
| 28 | [issue-008.md](./hardening-polish/issue-008.md) | 4.8 | Container auto-resize vs manual handle | **done** |
| 29 | [issue-011.md](./hardening-polish/issue-011.md) | 4.11 | Container-chain disconnect drops active path | **done** |
| 30 | [issue-012.md](./hardening-polish/issue-012.md) | 4.12 | Restore insert node onto connection by drag | **done** |
| 31 | [issue-013.md](./hardening-polish/issue-013.md) | 4.13 | Multi-select drag-onto container parenting | **done** |
| 32 | [issue-014.md](./hardening-polish/issue-014.md) | 4.14 | Shift-release connection on empty → create + connect | **done** |
| 33 | [issue-015.md](./hardening-polish/issue-015.md) | 4.15 | Ctrl/Cmd+Enter while editing → next connected node | open (`ready-for-agent`) |
| 34 | [issue-009.md](./hardening-polish/issue-009.md) | 4.9 | Rebrand NodeCode → NodePad | open (blocked by **4.13**, **4.14**, **4.15**) |
| 35 | [issue-010.md](./hardening-polish/issue-010.md) | 4.10 | GitHub README + project definition pack | open (**v0.1 LAST** — blocked by remaining **v0.1 ship** tickets only) |

**v0.1 ship frontier:** **4.13** → **4.15** (parallel OK) → **4.9** → **4.10** → hand to testers.  
Do **not** block ship on architecture Phase 5 / 6.

---

## After v0.1 ship — **v0.1.1** track

### `architecture-readiness` (Phase 5 → v0.1.1)

Explore → plan → stand up Phase 6 extracts. **Deferred out of v0.1** so testers get a build sooner; feedback should inform what to deepen. Still **not** parked until v0.5/v1.0 — run in **v0.1.1** after ship (ideally after first tester notes).

See [architecture-readiness/README.md](./architecture-readiness/README.md).

| Order | File | Legacy | Title | Status |
|------:|------|--------|-------|--------|
| — | [issue-001.md](./architecture-readiness/issue-001.md) | 5.1 | Codebase explore & health review | open (**v0.1.1**, blocked by **4.10**) |
| — | [issue-002.md](./architecture-readiness/issue-002.md) | 5.2 | Refactor plan + Phase 6 extract queue | open (**v0.1.1**, blocked by **5.1**) |
| — | [issue-003.md](./architecture-readiness/issue-003.md) | 5.3 | Decision log + publish Phase 6 Wave A | open (**v0.1.1**, blocked by **5.2**) |

### Phase 6 — module extracts (v0.1.1, created by 5.2 / 5.3)

Not filed yet. Do **not** invent empty 6.x issues before the plan exists. Does **not** block v0.1 **4.10**.

---

## How to use an issue

1. Open the next incomplete issue (status not `done` / `wontfix`) on the track you are shipping (**v0.1** vs **v0.1.1**).
2. Read **Hard Constraints**, **Goal**, **Acceptance criteria**, and **Do not**.
3. Implement only that issue.
4. Set `status: done` in front-matter when ACs are met; clear open triage labels.
5. Commit before starting the next issue.

`depends_on` still uses **legacy IDs** (`1.2a`, `2.1`, …) for stable cross-references.

### Special case: ticket **4.10** (v0.1 publish last)

[issue-010.md](./hardening-polish/issue-010.md) is blocked by **`ALL_OTHER_V0_1_SHIP_TICKETS`**: every other **v0.1 ship** issue must be `done` or `wontfix`.  

**Excluded from that gate (v0.1.1+):** Phase 5 `architecture-readiness/*`, future Phase 6 module-extract issues, and any ticket whose front-matter or this README marks `track: 0.1.1` (or later). Do not claim 4.10 while **4.13**, **4.15**, or **4.9** (or other open Phase 1–4 ship work) remains open.

## Reference specs

Product / architecture docs for agents live under [`v0.1-reference/`](./v0.1-reference/).  
Definition of Done for v0.1: every item in `NodeCode_v0.1_Acceptance_Criteria` is true.

**Source of truth (when needed):** IDEA.md → Agent Brief → Product Spec → Implementation Priority → Technical Architecture → Visual Design → Acceptance Criteria.

## Out of scope for the entire v0.1 queue

Do **not** pull these into an issue implementation:

- AI agent system
- Side connections with semantic meaning
- Export to real source files / folders
- True isolated sub-graph views
- Editable Code View with write-back
- Templates
- Code execution / hot-reload
- Language-specific formatting beyond basic indentation
- React, React Flow, TypeScript, or other large frameworks
