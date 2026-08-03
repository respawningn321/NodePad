---
title: "JSON/YAML validation indicators in Code View"
status: done
labels: []
legacy_id: "4.4"
phase: 4
depends_on:
  - "4.3"
feature: "hardening-polish"
issue: 4
---

# Ticket 4.4 — JSON/YAML validation indicators in Code View

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Indicators are **basic** — not a full language server.
- Never rewrite user node content to “fix” invalid output.
- Code View remains read-only.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

When the active Head is JSON or YAML, show a **basic validation indicator** on the Code View if assembled output is malformed:

1. Parse attempt on the assembled string (`JSON.parse` for JSON; lightweight YAML check or safe parse strategy without heavy deps).
2. Visual cue: status text or badge in Code View header (e.g. “Valid JSON” / “Invalid JSON: …”).
3. Invalid state must not block editing the graph; it is informational only.

## Acceptance criteria (from v0.1 AC §5)

- [x] Basic validation indicators appear in Code View for malformed JSON/YAML output.
- [x] Valid output shows a non-alarming positive or neutral state (or simply hides the error).
- [x] Plain Text and Markdown Heads do not show false JSON/YAML errors.
- [x] Indicator updates live as the graph changes.

## Files expected to be touched

- `src/view/codeView.js` — indicator UI
- `src/model/assembler.js` or small `src/model/validateOutput.js` — validate helper
- `index.html` — indicator styles (success/error using Tokyo Night red/green)

## Do not

- Do not auto-correct output.
- Do not add Monaco/CodeMirror or large editor dependencies.
- Do not validate Markdown beyond trivial optional checks.
- Do not block save when invalid.

## Done when

JSON/YAML Heads show a clear, live validity indicator on the assembled Code View string.

## Completion notes

- `src/model/validateOutput.js` — `validateAssembledOutput` / `validateJson` / `validateYamlLite` (no deps; never rewrites content).
- `src/view/codeView.js` — header badge updated on every `updateCodeView`.
- `index.html` — Tokyo Night green/red pill styles.
- Plain/Markdown hide the badge (`kind: 'none'`).
- Verify: `node scripts/verify-assembly-4.4.mjs`
