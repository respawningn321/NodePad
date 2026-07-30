# NodeCode — CONTEXT.md

NodeCode is a visual, node-based code organizer. It provides a free-form canvas where nodes hold editable code blocks, and top-to-bottom connections define the linear order of those blocks. A live Code View assembles the reachable nodes from the HEAD into readable source code.

## Domain Language

- **Node**: An editable block containing a title (note/comment) and a body (code/text). Nodes have optional top and/or bottom handles for connections.
- **Edge**: A connection between two nodes, always flowing from source bottom to target top.
- **HEAD**: The root node of the active path. Only one HEAD exists. It has only a bottom handle.
- **Active path**: The set of nodes reachable by following edges from the HEAD. Only active nodes appear in the Code View.
- **Inactive node**: A node not reachable from the HEAD. It remains visible on the canvas with reduced opacity.
- **Code View**: A read-only panel showing the assembled output of the active path in order.
- **Assembler**: The module that computes reachability, applies topological sort, and joins node content into final output.

## Tech Stack

- Plain HTML + CSS + JavaScript (ESM modules)
- Zero external dependencies — no frameworks, no build step, no npm packages
- Runs directly in a browser by opening `index.html`

## Visual Language

Tokyo Night (Night variant) palette:
- Canvas BG: `#1A1B26`, Panel BG: `#24283B`
- Active cyan: `#7DCFFF`
- Border: `#414868`, FG: `#C0CAF5`, FG Dim: `#A9B1D6`
