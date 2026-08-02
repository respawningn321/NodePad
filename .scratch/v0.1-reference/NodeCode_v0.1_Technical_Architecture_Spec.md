# NodeCode
Technical Architecture Specification — Version 0.1
Lightweight Custom Implementation  ·  Extends the v0 architecture
## 1. Goals of this Architecture
Stay extremely lightweight (must run comfortably alongside local LLMs on modest hardware)
Plain JavaScript only — no build step required for core logic
Single source of truth: the project object
Easy to extend later (custom nodes, AI agents, side connections, execution)
Clear separation of concerns so a coding agent can implement one module or phase at a time
Preserve all v0 behavior that is not explicitly changed by v0.1
## 2. High-Level Module Structure
Recommended folder layout (extends the v0 layout):
src/
main.js                 // entry point, wires everything together
state.js                // single source of truth + simple store
model/
project.js            // create / load / save + migration
node.js               // node helpers (incl. container flags)
edge.js               // edge helpers + validation
hierarchy.js          // parent/child, container expansion
assembler.js          // reachability + topo-sort + dispatch
translators/          // plain.js, json.js, yaml.js, markdown.js
view/
canvas.js             // pan, zoom, grid, node positioning
nodeView.js           // renders a single node (DOM)
connectionLayer.js    // SVG connections + routing + scissor
codeView.js           // toggleable Code View + tabs
ui.js                 // sidebar, top bar, chrome
interaction/
pointer.js            // drag, select, connect, marquee
multiSelect.js        // selection set, group drag, offsets
keyboard.js           // shortcuts
utils.js                // id generation, geometry helpers, etc.
## 3. Data Model (Single Source of Truth)
The entire application state lives in one plain JavaScript object. All UI is derived from it. Mutations go through small helper functions that update this object and then trigger a re-render.
Project shape (v0.1 / version 2):
{
  version: 2,
  name: "untitled",
  activeHeadId: null,              // id of the currently active Head
  openTabIds: [],                  // ordered list of Head ids shown as tabs
  selection: [],                   // array of currently selected node ids
  showTitlesInCodeView: true,
  codeViewOpen: false,
  viewport: { x: 0, y: 0, zoom: 1 },
  nodes: [
    {
      id: "n1",
      title: "Imports",
      content: "import ...",
      position: { x: 120, y: 80 },
      width: 320,
      height: 160,
      collapsed: false,
      // --- v0.1 additions ---
      isHead: false,               // true only for Head nodes
      documentType: null,          // "plain" | "json" | "yaml" | "markdown" (Heads only)
      isContainer: false,
      parentId: null,              // id of parent container, or null
      children: [],                // ordered list of child node ids (if container)
      applyIndentation: true,      // per-container toggle
      // optional type-specific settings (e.g. jsonIsArray, mdHeadingLevel, etc.)
      settings: {}
    }
  ],
  edges: [
    {
      id: "e1",
      source: "n1",                // bottom handle of source
      target: "n2"                 // top handle of target
    }
  ]
}
Notes on the model:
isHead + documentType replace the old single headId. A Head is identified by isHead: true.
activeHeadId is the single active file. openTabIds controls the Code View tab strip.
Hierarchy is stored both ways (parentId + children[]) for convenient traversal in either direction.
settings is a free object for document-type-specific options (jsonIsArray, yamlIsSequence, mdListType, etc.).
On load of a v0 (version: 1) file: set isHead = true on the old headId node, activeHeadId = old headId, documentType = "plain", version = 2.
## 4. Core Graph Rules
Handles: Head node has only a bottom handle. Every other node has top + bottom handles. No side handles ever.
Connections: Always source bottom → target top.
Single incoming edge: A node may have at most one incoming edge.
No cycles: Creating an edge that would form a cycle is rejected.
Head rules: A Head may still only have zero incoming edges (it is a root). Setting a new active Head does not clear other Heads.
Reachability: Only nodes reachable by following edges from activeHeadId are considered active for Code View and path highlighting.
Hierarchy: Children of a container only need connections among themselves. The parent owns external input/output edges.
## 5. Key Algorithms
### 5.1 Reachability
Simple graph walk starting from activeHeadId. Returns a Set of node ids that are on the active path. Everything not in this set is inactive (dimmed). Containers expand the walk into their children when the assembler needs the full ordered content.
### 5.2 Ordering (for Code View)
Topological sort of the reachable subgraph. When two nodes have no ordering dependency, break ties by spatial position: lower Y first, then lower X. Hierarchy is respected: a container’s children are ordered relative to each other and emitted after the container’s own content (if applyIndentation is true).
### 5.3 Assembly Dispatch
The assembler:
Walks the ordered reachable nodes (respecting hierarchy).
Looks up the active Head’s documentType.
Dispatches to the appropriate translator (plain / json / yaml / markdown).
Never re-parses or mutates the free-form content the user typed inside a node.
Each translator is responsible for emitting correct structural wrappers (braces, indentation, headings, etc.) around the node titles and content.
### 5.4 Multi-select Group Drag
When multiple nodes are selected and one is dragged, compute the delta once and apply the same delta to every selected node’s position. This preserves relative offsets.
### 5.5 Quick-connect & Chain Connect
Two-node: take the ordered selection [A, B], attempt edge A → B with full validation. Multi-node selection-order: walk consecutive pairs. Spatial-order: sort selection by Y then X, then walk consecutive pairs. Skip or report any pair that would violate max-one-incoming or cycle rules.
## 6. Rendering Approach
Nodes: Plain absolute-positioned DOM elements. Easy to style, collapse, and extend with container backgrounds or Head tags.
Connections: One SVG overlay. Draw paths from bottom handle of source to top handle of target. On hover: thicken + show scissor icon near midpoint.
Active vs Inactive: After every graph change, recompute the reachable set from activeHeadId. Active nodes get the cyan glow class. Inactive nodes get reduced-opacity. Active edges = solid cyan, inactive = dotted white.
Containers: Parent node expands its visual bounds to encompass children. Complementary background color. Collapsed state hides children but keeps the header + “File Head” label when appropriate.
Multi-select: Selected nodes receive a consistent selection outline / highlight that coexists with the active-path teal.
Canvas transform: Apply translate + scale on a wrapper element for pan and zoom.
Code View tabs: Simple browser-style tab strip driven by openTabIds. Clicking a tab sets activeHeadId and re-runs the assembler.
## 7. State Management
Keep it extremely simple:
One global project object (or a small store module that holds it).
All changes go through small pure-ish functions (addNode, moveNode, connect, setActiveHead, toggleContainer, groupSelection, toFile, etc.).
After any mutation, call a single render() (or targeted update) that refreshes the DOM and the Code View.
No heavy state library needed.
## 8. Persistence
Save: JSON.stringify(project, null, 2) → download or File System Access API.
Load: parse JSON → validate basic shape → migrate if version === 1 → replace current project → full render.
Keep the JSON human-readable and git-friendly.
## 9. Extension Points (for later)
node.type + node.attributes / settings → future custom node types and agent nodes
Side connections can be added as a new edge kind without breaking top→bottom rules
AI generation is just another way to set node.content or create sub-graphs
Execution / hot-reload can be added as a separate runtime module later
True file-system export can walk the same assembly pipeline and write real files
## 10. Implementation Order
Follow the phases defined in the Implementation Priority document. Do not jump ahead. Phase 0 can be completed almost entirely against the existing v0 codebase before any data-model migration is required.
— End of Technical Architecture Spec v0.1 —