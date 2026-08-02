---
title: "YAML sequence dual-path (leaf smart lines ≡ container children)"
status: done
labels: []
legacy_id: "3.9"
phase: 3
depends_on:
  - "3.3"
feature: "document-assembly"
issue: 9
priority: high
---

# Ticket 3.9 — YAML sequence dual-path (leaf smart lines ≡ container children)

## Hard Constraints

- Plain JavaScript only. Zero new dependencies.
- Do not break plain / JSON / Markdown or existing YAML graphs.
- Significant whitespace must stay valid YAML.
- Free-form item text is not re-parsed into a YAML AST. Users type their own scalars.
- Do not force list markers into the user’s typed content; assembler injects `- ` (or equivalent) structurally.

## Blocked by

- **3.3** YAML translator (done)

## Goal of this ticket only

Port Markdown / JSON-array ergonomics to **YAML sequences**:

1. **Leaf easy mode** — When a node is a sequence (`yamlIsSequence` / sequence structural mode), each non-empty content line is one sequence item. Assembler injects list markers and correct indent; user does not type `- ` on every line.
2. **Container structured mode** — Sequence container with one child per item emits the same list.
3. **Isomorphism** — Leaf and container paths produce **identical** Code View YAML for equivalent item texts.
4. Empty sequence stays valid (`[]` or empty sequence form already used by the translator — keep consistent with existing empty-sequence emission).

## Acceptance criteria

- [x] Under a YAML Head, leaf sequence mode: non-empty content lines become sequence items with correct markers/indent.
- [x] Container sequence with children ≡ leaf sequence for the same items (identical assembled string).
- [x] Nested sequence containers indent correctly (consistent indent size from Head where applicable).
- [x] User content inside items is left alone beyond structural markers.
- [x] Empty sequence / empty children do not emit junk.
- [x] Plain / JSON / Markdown unchanged.
- [x] Verify script covers leaf ≡ container isomorphism.

## Do not

- Do not implement mapping dual-path (ticket **3.10**).
- Do not implement JSON dual-path (tickets **3.7** / **3.8**).
- Do not implement selector UI (ticket **3.12**).
- Do not auto-type scalars.

## Done when

Sequence leaf and sequence container paths are demoable with matching Code View YAML.

## Completion notes

- `src/model/translators/yaml.js` — leaf sequence splits non-empty lines into `- ` items; container skips empty scalars; `splitNonEmptyLines` exported.
- Verify: `node scripts/verify-assembly-3.9.mjs`

