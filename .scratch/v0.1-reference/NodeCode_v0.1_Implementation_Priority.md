# NodeCode
v0.1 Implementation Priority Order
Final — Start with polish → foundation → structure → formats
This document defines the recommended implementation order for v0.1. Each phase builds on the previous one and delivers usable value. Work is sequenced so early wins improve the current editor while the larger structural changes are introduced cleanly.
## Technical Constraint (applies to every phase)
Keep the dependency surface small so NodeCode can run alongside local agents on modest hardware. No React, no React Flow, and no other large UI frameworks. Prefer native browser APIs and lightweight vanilla JS; only introduce a library when it is clearly justified.
## Phase 0 — Immediate Polish (v0 cleanup)
Small, high-visibility improvements that make the existing editor feel more finished. Do these first.
### 0.1 Scissor-icon disconnect affordance
On edge hover: thicken the edge slightly
Show a clear scissor (or ×) icon near the middle of the edge
Change cursor to pointer / indication that the edge is interactive
Click still removes the connection (existing behavior)
Optional short tooltip: “Click to disconnect”
Why first: Users already discovered the click-to-disconnect behavior is unclear. This is pure UX polish with almost no risk.
### 0.2 Multi-select foundation
Ctrl + click to add/remove nodes from selection (preserve relative canvas offsets when dragging the group)
Bounding-box (marquee) selection by dragging on empty canvas
Visual selection state (outline / highlight) consistent with existing teal active language
Basic group drag once multiple nodes are selected
Why early: Almost every later feature (Group, To File, bulk disconnect, auto-arrange, quick-connect) depends on solid multi-select.
### 0.3 Quick-connect two nodes
Select node A, then select node B (sequential selection)
Right-click → “Connect” (or dedicated keybind later)
Creates edge from A → B, respecting existing rules: top→bottom only, max one incoming edge, no cycles
If connection would be invalid, show a clear reason and do nothing
Why in Phase 0: Connecting distant or off-screen nodes via drag is a common pain point in node-based UIs. This sequential select + action pattern removes that friction with minimal new infrastructure.
### 0.4 Multi-node chain connect (immediate follow-up)
Once two-node quick-connect and multi-select feel solid, add these as a small extension:
Connect by selection order — select A, B, C, D → “Connect in selection order” wires A→B→C→D
Connect by spatial order — multi-select a group → “Connect by position” sorts Y-then-X and wires them as a chain
Both still respect max-one-incoming and no-cycle rules; invalid links are skipped or reported
These are documented here as a reminder so they are not forgotten after the two-node version ships.
## Phase 1 — Selection Actions & Head Redesign Prep
### 1.1 Multi-select right-click actions (basic)
Disconnect selection from any outside edges
Delete selection
Duplicate selection (nice-to-have at this stage; preferred as required)
### 1.2 Head model refactor
Stop treating Head as a content-contributing node
Head becomes pure config: document type + structure settings + file identity
Head never appears in assembled Code View output
Support multiple Heads on the canvas
Only one Head is “active” at a time
Active Head keeps existing teal glow + path highlighting
Non-active Heads keep a Head tag but otherwise look like normal nodes (full opacity)
Remove “promote existing node to Head”
Add “New Head / New File” to canvas right-click menu
New project = empty canvas (no auto Head)
### 1.3 Code View tabs
Browser-style tab strip in Code View
Setting a Head active adds it to the tab list
Closing a tab only removes it from the open list
Clicking a tab switches the active Head and refreshes Code View
## Phase 2 — Containers & Structural Hierarchy
### 2.1 Container flag & creation
Any node can be marked as a container (right-click or drag-onto)
Drag a node onto another → target becomes parent, dragged becomes child
Visual expansion of parent to encompass children
Collapsible containers (simple in-place expand/collapse)
Normal containers get complementary background color treatment
Head can also be a container (“File Head” label when collapsed)
### 2.2 Hierarchy rules
Children only need connections among themselves at their level
Parent owns external input/output
Nesting fully supported
“Apply indentation” toggle per container (default on)
### 2.3 Multi-select → structure actions
“Group” — wrap selection in a normal container
“To File” — wrap selection in a new Head container
Auto-arrange selection into a clean connection line (can be later in this phase)
## Phase 3 — Document-Type Assembly Engine
This is the core of the structured-text foundation. Implement translators that turn the graph under the active Head into correctly formatted output.
### 3.1 Shared assembly pipeline
Walk reachable nodes from active Head (topo-sort + Y-then-X)
Respect container hierarchy and indentation toggle
Never re-parse or alter free-form content the user typed inside a node
### 3.2 Plain Text translator
Simplest case — content + optional indent for children
Head settings for spacing / indent size
### 3.3 JSON translator
Regular node → “title”: value
Container → “title”: { content + children }
Assembler injects {}, commas, indentation
Quick action: swap {} ↔ [] on any node/container under a JSON Head
Empty container still emits key with empty object/array
### 3.4 YAML translator
Parallel rules under YAML conventions
Quick action: mapping ↔ sequence
Correct significant whitespace
### 3.5 Markdown translator
Regular node → content as-is
Container title → heading or list item; children nest
Quick actions: heading level, list type, blockquote
### 3.6 Type-specific container settings UI
Settings panel on a container only shows controls relevant to the active document type
Defaults stay smart — users should rarely need to open them
## Phase 4 — Hardening & Polish
Edge-case verification (empty containers, pre-structured content, deep nesting, type switching)
Visual polish pass on Head vs container vs normal node states
Performance check with moderately large graphs
Save/load compatibility for new fields (document type, container flags, etc.)
Basic validation indicators in Code View for JSON/YAML (malformed output)
## Summary Order
Phase
Focus
Outcome
0
Scissor + Multi-select + 2-node quick-connect
Immediate UX wins on current editor
0.4
Multi-node chain connect (order + spatial)
Fast chain wiring of groups
1
Head redesign + Code View tabs
Multi-file model working
2
Containers + hierarchy
Structural grouping & indentation
3
Document-type translators
JSON / YAML / MD / Text assemble correctly
4
Hardening & polish
Stable, shippable v0.1
After Phase 4 the structured-text foundation is complete. The next major effort (AI agent system, side connections, export, etc.) can begin on top of a solid base — still under the same lean-dependency constraint.
— End of Implementation Priority Order (Final) —