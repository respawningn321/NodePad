# NodeCode
Visual Design Specification — Version 0.1
Nodes, Connections, Containers, Heads & UI Layout  ·  Locked Baseline + v0.1 Additions
## 1. Overview
This document locks the visual language for nodes, connections, containers, Heads, multi-select, and the overall application shell. It extends the v0 Visual Design Spec. The goal remains a clear, high-contrast active path that is easy to follow, while inactive elements remain visible but secondary.
## 2. UI Layout / Application Shell
The overall interface follows a clean, minimal dark layout inspired by modern developer tools.
### Main Regions
Left Sidebar — Slim vertical toolbar with icons for core actions (search, layers/nodes, connections, edit, list view, focus/target, etc.). Active tool indicated by a vertical accent bar.
Top Bar — Utility actions (share/export, etc.). File-level switching is now handled primarily by the Code View tabs.
Canvas — Large central free-form area with subtle grid. This is where nodes live.
Code View Panel — Optional panel that can be toggled on/off. When open it appears on the right side. Contains a browser-style tab strip for open Heads + the live assembled output of the active Head. Read-only in v0.1.
### Layout Behavior
Code View is a toggle. When open, the split between Canvas and Code View is resizable.
Code View updates live as the graph changes.
Empty canvas state should feel open and inviting, with the subtle grid providing spatial reference.
## 3. Node Structure (Common)
Every node consists of three zones:
Header bar — darker strip containing the title (and Head badge when applicable)
Body — main content area (code / text)
Handles — circular connection points
### Handle Rules (Strict)
Head node → only bottom handle
All other nodes → top + bottom handles only
No side handles under any circumstances
## 4. Node Variants
### A. Active Head (or Active Head-container)
Strong cyan outer glow + matching cyan border
Darker blue header bar with bold white “HEAD” (or “FILE HEAD”) label
Title appears below the header
Full opacity
Only bottom circular handle (light/white)
Reachable path from this Head is highlighted with the same teal/cyan language
### B. Non-active Head
Keeps the Head (or File Head) tag / badge so it remains identifiable
Otherwise looks like a normal non-active node
Full opacity (so it remains findable on a busy canvas)
No cyan glow
### C. Active Normal Node
Same cyan border + soft cyan glow as the active Head
Standard dark header with white title
Full opacity
Top + bottom circular handles
### D. Inactive / Non-reachable Node
No glow
Slightly reduced opacity (enough to sit clearly behind the active path)
Muted / desaturated border and text
Top + bottom handles still present
Remains fully readable
### E. Normal Container (non-Head)
Receives a complementary background color treatment (distinct from the teal active path)
Still shows its own title + content
Visually expands to encompass its children when expanded
Collapsed state: header remains fully visible, body + children hidden, handles stay active
### F. Multi-select State
Selected nodes receive a clear selection outline / highlight that coexists with the active-path cyan language
The selection visual must remain distinguishable even when the node is also on the active path
## 5. Connection Styles
Connections always leave a bottom handle and enter a top handle. When routing between columns, the line travels through open space and never through a node body.
Active edge: Solid, matching cyan of the active Head
Inactive edge: Dotted white
Hover (any edge): Slight thickening + clear scissor (or ×) icon near the middle of the edge + cursor changes to pointer. Optional tooltip “Click to disconnect”. Click removes the connection.
## 6. Color Reference — Tokyo Night (unchanged)
The entire UI continues to use the Tokyo Night (Night) color scheme established in v0.
Canvas background: #1A1B26
Panel / secondary: #24283B
Active cyan: #7DCFFF (glow, border, active lines)
HEAD header: deeper blue
Inactive: muted + reduced opacity
Handles: light / white circles
Normal container background: complementary treatment (choose a subtle, non-conflicting tone from the palette, e.g. a muted purple or deeper storm variant)
## 7. Visual Hierarchy & Interaction Notes
The active path (active Head + connected active nodes + solid cyan lines) must dominate the canvas.
Inactive nodes and dotted white lines stay visible but clearly secondary.
Non-active Heads remain fully opaque and tagged so the user can always locate other files.
Containers expand visually; collapsed state keeps the header fully visible.
Multi-select highlight must not fight the active-path cyan.
Scissor affordance on edges must be obvious on hover without cluttering the idle state.
— End of Visual Design Spec v0.1 —