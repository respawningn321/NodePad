---
title: "YAML mapping dual-path (title=key, content values, smart newlines)"
status: done
labels: []
legacy_id: "3.10"
phase: 3
depends_on:
  - "3.3"
feature: "document-assembly"
issue: 10
priority: high
---

# Ticket 3.10 — YAML mapping dual-path (title=key, content values, smart newlines)

## Hard Constraints

- Plain JavaScript only. Zero new dependencies.
- Do not break plain / JSON / Markdown or existing YAML graphs.
- **Title / note = key.** Content = value region.
- Newlines in content structure multi-line / multi-piece values under that key with correct YAML significant whitespace. Prefer parallel ergonomics to JSON object dual-path (**3.8**): help with separation without corrupting user-typed commas or separators.
- Users type their own scalars (quotes, numbers, etc.). Auto type helpers are **out of scope**.

## Blocked by

- **3.3** YAML translator (done)

## Goal of this ticket only

1. **Leaf easy mode (mapping)** — One node is one mapping entry: title → key; content → value (multi-line content supported with correct block indent).
2. **Container structured mode** — Mapping container with child nodes (each child title=key, content=value) assembles the same mapping.
3. **Isomorphism** — Leaf/broken-apart vs container children produce **identical** Code View YAML for equivalent keys/values.
4. Empty mapping stays valid (`{}` or existing empty-mapping form).

### Line / value rules (decision locked — parallel to JSON 3.8)

| Part | Role |
|------|------|
| Title / note | Mapping key |
| Content | Value text as the user typed it |
| Newlines in content | Structure multi-line / multi-piece values; assembler owns structural whitespace (and any needed separators) without breaking user-typed separators |
| Types | User-authored; no auto-quoting |

## Acceptance criteria

- [x] Under a YAML Head, mapping leaf: title is key; content is value with multi-line handling that stays valid YAML.
- [x] User-typed separators/commas in content are not corrupted.
- [x] Container mapping with children ≡ equivalent leaf/broken-apart representation (identical Code View string for equivalent content).
- [x] Nested mappings/sequences under mapping children keep correct indent.
- [x] Free-form values not re-parsed into a typed AST.
- [x] Empty mapping / empty keys handled without junk.
- [x] Plain / JSON / Markdown unchanged.
- [x] Verify script covers isomorphism + multi-line values.

## Do not

- Do not implement sequence dual-path (ticket **3.9**) except shared helpers if present.
- Do not implement JSON object dual-path (**3.8**) except shared conceptual rules.
- Do not implement selector UI (**3.12**).
- Do not add type-inference.

## Done when

Mapping leaf (title=key, content=values) and mapping container paths match in Code View.

## Completion notes

- Mapping leaf multi-line values use structural block indent; junk empty title+content skipped; nested map/seq indent preserved.
- Verify: `node scripts/verify-assembly-3.10.mjs`

