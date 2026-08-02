---
title: "JSON/YAML validation indicators in Code View"
status: open
labels:
  - ready-for-agent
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

- [ ] Basic validation indicators appear in Code View for malformed JSON/YAML output.
- [ ] Valid output shows a non-alarming positive or neutral state (or simply hides the error).
- [ ] Plain Text and Markdown Heads do not show false JSON/YAML errors.
- [ ] Indicator updates live as the graph changes.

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
