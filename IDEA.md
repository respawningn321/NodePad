## What this project is

NodeCode is a visual, free-form canvas for planning and organizing blocks of text or code.

- Nodes hold editable content (title + body).
- Connections and containers define structure and order.
- A live Code View shows the resulting assembled document as clean, readable text.

The node graph is the plan.  
The Code View is simply that plan correctly translated into a document — as if the user had written it themselves.

It is **not** a full IDE, code executor, or AI coding assistant (those come later). It is the bridge between flowchart-style planning and actual files.

## Current version: v0.1

v0 delivered a working visual text editor with a single Head, linear connections, and basic Code View.

v0.1 adds:

- Multi-file support via multiple Head nodes (only one active at a time)
- Structural containers with nesting, visual expansion, and collapsible state
- Indentation driven by container hierarchy
- Proper document-type assembly for Plain Text, JSON, YAML, and Markdown
- Multi-select, quick-connect, scissor disconnect affordance, and Code View tabs

## Core philosophy

- Keep the number of distinct node types small. Prefer capability flags over many special node kinds.
- Free-form content the user types inside a node is never re-parsed or “fixed” by the graph.
- Smart defaults so users rarely need to open settings.
- The graph should usually be faster than typing the structure by hand.

## Hard technical constraints (non-negotiable)

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Must stay lightweight enough to run comfortably alongside local LLMs on modest hardware.
- Connection rules: Head = bottom handle only. All other nodes = top + bottom only. No side handles ever.
- Connections always go source bottom → target top.
- Max one incoming edge per node. Cycles are forbidden.
- Single source of truth = the project object. All UI is derived from it.

## What success looks like for v0.1

When the Acceptance Criteria are fully satisfied:

- Users can create multiple files (Heads), switch between them with tabs, and see correct assembled output.
- Containers provide real structural indentation (or pure visual grouping when toggled off).
- JSON / YAML / Markdown / Plain Text all assemble correctly from the same graph.
- Multi-select + quick-connect + scissor disconnect make the canvas feel fast and modern.
- The whole app remains lean and runnable next to local models.

## Out of scope for v0.1 (do not implement)

- AI agent system
- Side connections with semantic meaning
- Export to real source files / folders
- True isolated sub-graph views
- Editable Code View with write-back
- Templates
- Code execution or hot-reload
- Language-specific formatting beyond basic indentation
- Heavy frameworks or large dependency surface

## Document map (read in this order when needed)

1. `soul.md` — who you are and the hard rules
2. `idea.md` — this file (high-level vision)
3. Agent Brief → Product Spec → Implementation Priority → Technical Architecture → Visual Design → Acceptance Criteria

Work is done ticket-by-ticket following the Implementation Priority.  
Never expand scope beyond the current ticket.
