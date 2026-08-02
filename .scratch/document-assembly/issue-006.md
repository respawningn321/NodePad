---
title: "Plain Head settings sole indent gate + Head inline document chrome"
status: done
labels: []
legacy_id: "3.6"
phase: 3
depends_on:
  - "3.1"
feature: "document-assembly"
issue: 6
---

# Ticket 3.6 — Plain Head settings sole indent gate + Head inline document chrome

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Assembler **never re-parses, reformats, or “fixes”** free-form content the user typed inside a node. User-typed indentation inside content is left alone.
- Head content itself is still excluded from assembled Code View output (pure config / notes).
- Single source of truth = project object (Head `documentType` + Head structure settings).
- Do not implement out-of-scope v0.1 features (no styles/colors work via the cog; no JSON/YAML/Markdown translators here).

## Goal of this ticket only

Two tightly coupled Plain/Head deliverables that gate later document-type work:

### A. Plain Text indentation (Word-style first line only)

1. For **Plain Text** Heads, **any assembler-applied indent** is gated **only** by Plain **Head settings** — not by container depth alone and not by other implicit rules.
2. When that Head setting enables indent help: apply a **Word-like first-line indent only** (first line of each paragraph). Continuation lines of the same paragraph are **not** assembler-indented. New paragraphs (blank line / paragraph break before them) may receive first-line indent again.
3. **v0.1:** first-line only — no “indent every line” option. User handles the rest by typing in content if they want more. Options later only if it becomes a burden.
4. If the user already indented characters while authoring content, the Head **must not reformat** that content — Head settings only add a **helping hand** (prefix first lines when enabled), never rewrite existing whitespace inside the free-form body beyond that optional first-line help.

### B. Head node chrome (inline, without opening cog first)

On the **Head** node, layout and controls are:

1. **Title / note**
2. **Visible document-type picker** + **settings relevant to the current document type** (for Plain: spacing, indent-on/off / indent size as needed for first-line help, etc.; other types may show stubs or minimal controls until their translator tickets)
3. **Content** (notes / config body — still not assembled as document text)

The cog / settings menu **may remain** for now. Repurposing it for styles and colors is **strictly out of scope for v0.1**.

## Acceptance criteria

- [x] Under a Plain Text Head, assembler does **not** apply hierarchy/container indent unless the Plain Head settings enable that help.
- [x] When enabled, only **first-line** indent is applied (Word-style paragraphs); later lines of the same paragraph are not assembler-indented.
- [x] Free-form content whitespace the user typed is preserved; the pipeline does not reformat or “correct” their indentation.
- [x] Head node shows title/note → **inline document type picker** + **type-relevant settings** → content, without requiring the cog or context menu for those controls.
- [x] Changing document type or Plain structure settings updates live Code View for the active Head.
- [x] Head content still never appears as assembled document body.
- [x] Cog may still exist; no styles/colors work in this ticket.

## Completion notes

- Plain indent gated by Head `settings.plainIndentHelp` (opt-in, default off).
- When on: `firstLineIndent` only (paragraph first lines); depth still from hierarchy/`applyIndentation`.
- Head inline chrome: type picker + Plain spacing / first-line indent / indent size; stubs for other types.
- State: `setDocumentType`, `setPlainIndentHelp`.
- Verify: `node scripts/verify-assembly-3.6.mjs`

## Blocked by

- **3.1** Shared assembly pipeline (done)

## Blocks (downstream)

Other document-type implementations must wait on this ticket so Head chrome + Plain indent policy are stable:

- **3.2** JSON translator  
- **3.3** YAML translator (via 3.2)  
- **3.4** Markdown translator (via 3.3)  
- **3.5** Type-specific container settings (via 3.4)

## Do not

- Do not implement full JSON / YAML / Markdown formatting (tickets **3.2–3.4**).
- Do not implement type-specific **container** settings UI beyond what the Head chrome needs for Plain (**3.5**).
- Do not add multi-option indent modes (hanging, indent-all-lines, etc.) in v0.1.
- Do not reformat user-authored content whitespace.
- Do not implement NodePad rebrand (**4.9**) or visual styles/colors.

## Done when

A Plain Head can opt into first-line-only indent help from Head settings alone; user content is never reformatted; and every Head exposes document type + relevant settings inline on the node.
