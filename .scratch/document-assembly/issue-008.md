---
title: "JSON object dual-path (title=key, content values, smart commas)"
status: done
labels: []
legacy_id: "3.8"
phase: 3
depends_on:
  - "3.2"
feature: "document-assembly"
issue: 8
priority: high
---

# Ticket 3.8 — JSON object dual-path (title=key, content values, smart commas)

## Hard Constraints

- Plain JavaScript only. Zero new dependencies.
- Do not break plain / YAML / Markdown or existing JSON graphs.
- **Title / note = key.** Content body = value region.
- **Newlines in content** help separate value pieces; the assembler inserts **commas between value lines** when the user did not already provide separation. If the user typed commas themselves, leave their typing intact (no double commas, no stripping of intentional commas).
- Users are responsible for value typing (quotes around strings, bare numbers, etc.). Auto type helpers are **out of scope**.
- Head JSON layout (`pretty` | `compact`) must drive multi-line / single-line emission of the object and its entries.

## Blocked by

- **3.2** JSON translator (done)

## Goal of this ticket only

1. **Leaf easy mode (object)** — One node is one object entry: title → JSON key; content lines → value side with smart comma separation between lines when needed.
2. **Container structured mode** — Object container with child nodes (each child title=key, content=value) assembles the same object.
3. **Isomorphism** — Flat (leaf entries chained or single multi-line leaf where applicable) vs broken-apart container children produce **identical** Code View output for equivalent keys/values.
4. Empty object stays valid (`{}`).

### Line / value rules (decision locked)

| Part | Role |
|------|------|
| Title / note | Object key (structural) |
| Content | Value text as the user typed it |
| Newlines in content | Separate value pieces; assembler may insert commas **between** lines for valid multi-piece values without forcing users to type those commas |
| User-typed commas | Respected — do not break or double-insert |
| Types | User-authored in the value text; no auto-quoting |

## Acceptance criteria

- [x] Under a JSON Head, object leaf: title becomes key; content is the value region with newline → comma help as specified.
- [x] User-typed commas in content are preserved and do not produce invalid doubled separators.
- [x] Container object with children (title=key per child) ≡ equivalent leaf/broken-apart representation in Code View (identical string for equivalent content).
- [x] Head `pretty` / `compact` is respected.
- [x] Free-form value text is not re-parsed into a typed AST; no auto string/number wrapping.
- [x] Empty object / empty keys handled without junk.
- [x] Plain / YAML / Markdown unchanged.
- [x] Verify script covers isomorphism + comma edge cases + pretty/compact.

## Do not

- Do not implement array dual-path (ticket **3.7**) except reusing shared helpers if already present.
- Do not implement YAML mapping dual-path (**3.10**).
- Do not implement selector UI (**3.11**).
- Do not add type-inference or auto-quote features.

## Done when

Object leaf (title=key, content=values) and object container paths match in Code View under pretty and compact.

## Completion notes

- `src/model/translators/json.js` — object leaf values use `applySmartCommasToLines` (pretty) / compact fold; container children title=key; junk empty title+content entries skipped.
- Flat leaf entries ≡ container children body (indent-normalized).
- Verify: `node scripts/verify-assembly-3.8.mjs`

