# NodeCode
Acceptance Criteria — Version 0.1
v0.1 is complete only when every item below is true
## 1. Phase 0 — Immediate Polish
### Scissor-icon disconnect
Hovering an edge thickens it slightly and shows a clear scissor (or ×) icon near the middle
Cursor changes to pointer / interactive indication
Click still removes the connection (existing behavior preserved)
Optional short tooltip “Click to disconnect” appears
### Multi-select foundation
Ctrl + click adds/removes a node from the current selection
Relative canvas offsets of selected nodes are preserved when the group is dragged
Bounding-box (marquee) selection works by dragging on empty canvas
Visual selection state (outline / highlight) is consistent with existing teal active language
Basic group drag works once multiple nodes are selected
### Quick-connect
Select node A then node B → right-click “Connect” (or keybind) creates edge A → B
Connection respects existing rules: top→bottom only, max one incoming edge, no cycles
Invalid connection shows a clear reason and does nothing
Multi-node chain connect by selection order works (A → B → C → D)
Multi-node chain connect by spatial order (Y-then-X) works
Invalid links in a chain are skipped or clearly reported
## 2. Phase 1 — Selection Actions & Head Redesign
### Multi-select right-click actions
Disconnect selection from any outside edges
Delete selection
Duplicate selection (at least as a nice-to-have; preferred as required)
### Head model
Head is pure config: document type + structure settings + file identity
Head never appears in assembled Code View output
Multiple Heads are supported on the canvas
Only one Head is active at a time
Active Head keeps existing teal glow + path highlighting of reachable nodes
Non-active Heads keep a Head tag but otherwise look like normal nodes (full opacity)
“Promote existing node to Head” is removed
Canvas right-click offers “New Head / New File”
New project starts with an empty canvas (no auto Head)
### Code View tabs
Browser-style tab strip appears in Code View
Setting a Head active adds it to the tab list
Closing a tab only removes it from the open list; the Head stays on the canvas
Clicking a tab switches the active Head and refreshes Code View
## 3. Phase 2 — Containers & Structural Hierarchy
Any node can be marked as a container (right-click or drag-onto)
Dragging a node onto another makes the target the parent and the dragged node a child
Parent visually expands to encompass its children
Containers are collapsible (simple in-place expand/collapse)
Normal containers receive complementary background color treatment
Head can also be a container; collapsed state shows “File Head” label
Children only need connections among themselves at their level; parent owns external input/output
Nesting is fully supported
“Apply indentation” toggle exists per container (default on)
Multi-select → “Group” wraps selection in a normal container
Multi-select → “To File” wraps selection in a new Head container
## 4. Phase 3 — Document-Type Assembly Engine
Shared assembly pipeline walks reachable nodes from active Head (topo-sort + Y-then-X)
Pipeline respects container hierarchy and the indentation toggle
Assembler never re-parses or alters free-form content the user typed inside a node
Plain Text translator produces content + optional indent for children
JSON translator emits correct key-value / object / array structure with braces, commas, indentation
Quick action to swap {} ↔ [] on any node/container under a JSON Head
YAML translator follows parallel rules with correct significant whitespace
Quick action to swap mapping ↔ sequence under YAML
Markdown translator treats container titles as headings or list items; children nest
Quick actions for heading level, list type, blockquote under Markdown
Type-specific container settings UI shows only controls relevant to the active document type
Smart defaults keep the common case free of configuration
## 5. Phase 4 & Cross-Cutting Requirements
Empty containers still emit the key/title with empty structure so the outline remains visible
Pre-structured content inside a node is left completely alone
Deep nesting applies the same rules recursively with no artificial depth limit
Orphan nodes (not reachable from any Head) stay dimmed and never appear in Code View
Switching document type on a Head re-interprets the existing graph under the new rules; content is preserved
Save / load is compatible with new fields (document type, container flags, hierarchy, etc.)
v0 project files migrate cleanly (old headId becomes the active Head, documentType defaults to plain text)
Basic validation indicators appear in Code View for malformed JSON/YAML output
Performance remains acceptable with moderately large graphs
Visual polish pass completed on Head vs container vs normal node states
## 6. Explicitly Out of Scope for v0.1 (Must NOT be required)
AI agent system
Side connections with semantic meaning
Export to real source files / folders
True isolated sub-graph views
Editable Code View with write-back
Templates
Code execution or hot-reload
Language-specific code formatting beyond basic indentation
Heavy editor frameworks or large dependency surface
— End of Acceptance Criteria v0.1 —