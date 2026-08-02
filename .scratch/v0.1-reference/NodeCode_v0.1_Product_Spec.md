# NodeCode
Visual Node-Based Document & Code Organizer
Product Specification — Version 0.1 (Final)
## 1. Vision & Philosophy
NodeCode is a visual, free-form canvas for planning and organizing blocks of text or code. Nodes hold editable content. Connections and containers define structure and order. A live Code View shows the resulting assembled document as clean, readable text.
The node graph is the plan. The Code View is simply that plan correctly translated into a document — as if the user had written it themselves. The goal is the bridge between flowchart-style planning and actual files, not a replacement for a full IDE or traditional text editor.
v0 delivered a working visual text editor. v0.1 adds multi-file support, structural containers with indentation, and proper handling of common structured text formats (Plain Text, JSON, YAML, Markdown).
## 2. Goals for v0.1
### Must Have
Scissor-icon disconnect affordance on edges (clear visual cue)
Multi-select: Ctrl+click (preserve offsets) + bounding-box selection
Quick-connect (two nodes): select node A, then node B → right-click or keybind to connect them
Multiple Head nodes — each Head represents one file
Only one Head active at a time; Code View shows only that file
Head is pure file config / metadata (never appears in assembled output)
Document type set on the Head (Plain Text, JSON, YAML, Markdown)
Container nodes with nesting, visual expansion, and collapsible state
Indentation driven by container hierarchy (toggleable per container)
Type-specific translation rules for JSON, YAML, Markdown, and Plain Text
Smart defaults so users rarely need to open settings
Code View tabs (browser-style) for switching between open Heads/files
Right-click creation: New Head / New File, Group, To File
### Near-term follow-up (after two-node quick-connect)
Multi-node chain connect by selection order (A → B → C → D in the order clicked)
Multi-node chain connect by spatial order (Y-then-X sort of the selection)
### Explicitly Out of Scope for v0.1
AI agent system (planned for later)
Heavy editor frameworks / large dependency surface
Export to real source files / folders
Side connections with semantic meaning
True isolated sub-graph views (use simple expand/collapse instead)
Code execution or hot-reload
Templates
Language-specific code formatting beyond basic indentation
## 3. Core Model Changes from v0
### 3.1 Head Nodes (Files)
Heads are no longer content nodes. A Head is a pure file configuration node that:
Sets the document type (Plain Text, JSON, YAML, Markdown)
Holds structure settings (indent size, spacing rules, etc.)
Owns the file identity
Never contributes text to the assembled Code View output
Multiple Heads are allowed. Each Head = one file. Only one Head can be active at a time.
Switching active Head: right-click → “Set as active”, or via Code View tabs.
New project starts with an empty canvas (no pre-populated Head).
### 3.2 Creation & Promotion Rules
Canvas right-click → “New Head / New File”
Promoting an existing normal node to Head is removed
Multi-select → right-click → “To File” (wraps selection in a new Head container)
Multi-select → right-click → “Group” (wraps selection in a normal container)
### 3.3 Containers / Encapsulation
Containers provide visual grouping and structural indentation.
Create via right-click “Set as container” or by dragging a node onto another (target becomes parent)
Full nesting is supported
Container visually expands to encompass its children
Children only need connections among themselves at their level
Parent owns the external input/output connections (acts as group entry/exit)
By default, hierarchy produces real indentation when assembled
Each container can toggle “Apply indentation” off → pure visual group
Containers are collapsible (simple in-place expand/collapse — no isolated sub-graph)
### 3.4 Multi-Select & Quick-Connect
Ctrl + click individual nodes (preserves relative offsets)
Bounding-box drag selection
Two-node quick-connect: select first node, then second node → right-click “Connect” or keybind creates the edge from first → second (respects existing connection rules: top→bottom, max one incoming, no cycles)
Multi-node chain connect (follow-up): by selection order or by spatial order (Y-then-X)
Later right-click actions on a selection: auto-arrange into connection line, Group, To File, Disconnect from outside edges
## 4. Visual Language
### Heads
Active Head / Active Head-container: existing teal glow + path highlighting of reachable nodes
Collapsed Head-container: marked “File Head” for easy identification
Non-active Heads: keep the Head tag but otherwise look like normal non-active nodes (full opacity so they remain findable)
### Containers
Normal containers receive a complementary background color to the teal active path
They still show their own title + content
Children are indented after the container’s content in Code View
### Edges
Hover over an edge shows a scissor icon near the middle + slight thickening
Cursor changes to indicate click-to-disconnect
Click removes the connection
## 5. Document Types & Assembly Rules
The document type set on the active Head controls how every reachable node and container is translated into the Code View. Smart defaults are prioritized so the common case requires almost no configuration.
### 5.1 Plain Text
Regular node → content as-is
Container → content + indented children (paragraph-style)
Minimal extra formatting; Head settings control spacing and indent size
### 5.2 JSON
Regular node → “title”: value  (key-value pair)
Container → “title”: { content + children }
Assembler injects braces, commas, and indentation
Quick action on any node/container under a JSON Head: swap between object {} and array []
Users may still type fully structured JSON inside a single node’s content
### 5.3 YAML
Parallel rules under YAML conventions
Regular node → title: value
Container → title: + nested children
Quick action: swap between mapping and sequence
Assembler handles significant whitespace
### 5.4 Markdown
Regular node → content as-is
Container → title becomes heading or list item; children nest underneath
Quick actions: heading level (H1–H6), unordered/ordered list, blockquote, etc.
### 5.5 Common Principles
Title/note of containers is used as the key or structural entry point where appropriate
Free-form content is always allowed — the graph never re-parses or “fixes” what the user typed inside a node
Type-specific options appear only when the active document type supports them
Goal: the graph should usually be faster than typing the structure by hand
## 6. Edge Case Handling
Empty container → still emit the key/title with empty structure ({} / [] / heading) so the outline remains visible
Pre-structured content inside a node → left completely alone; graph only adds structure around it
Deep nesting → same rules applied recursively; no artificial depth limit
Orphan nodes (not reachable from any Head) → stay dimmed, never appear in Code View
Switching document type on a Head → re-interpret existing graph under new rules; content is preserved
Mixed object/array settings among children → each child follows its own setting; parent just wraps them
## 7. Code View
Browser-style tabs for open Heads/files
Setting a Head active (right-click or other) adds it to the tab list
Closing a tab only removes it from the open list; the Head itself stays on the canvas
Code View remains read-only in v0.1
Live update as the graph changes
## 8. Node Type Philosophy
Keep the number of distinct node types small. Prefer that any node can do most things; special types (Head, and later agent-related) only add the extra capabilities that truly need to be distinct. Types are capability flags, not completely different creatures.
## 9. Color Palette — Tokyo Night (unchanged)
The entire UI continues to use the Tokyo Night (Night) color scheme established in v0. Core: BG #1A1B26, FG #C0CAF5, Blue accent #7AA2F7, Purple #BB9AF7, Cyan #7DCFFF, etc. Head active path uses the existing teal/cyan glow. Normal containers use a complementary background treatment.
## 10. Technical Constraints & Notes
Primary constraint: keep the dependency surface small so NodeCode can run comfortably alongside local agents on modest hardware.
No React, no React Flow, and no other large UI frameworks
Prefer native browser APIs, lightweight vanilla JS, or minimal libraries only when clearly justified
Project format stays versioned human-readable JSON (extend with new fields for Heads, containers, document type, etc.)
Assembly engine must become format-aware (JSON / YAML / Markdown / Text translators)
Any future richer editor (syntax highlighting, pop-out editing) must be evaluated against the same lean footprint rule
## 11. Intentionally Deferred
AI agent system that treats the node graph as prompt structure
Side connections for context passing
Export to real source files
True sub-graph isolation
Editable Code View with write-back
Language-aware code features beyond indentation
Templates
Execution / hot-reload
— End of Product Specification v0.1 (Final) —