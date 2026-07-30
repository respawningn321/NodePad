# NodeCode v0 — Implementation Status

**Date:** 2026-07-30  
**Scope:** MVP defined by Product Spec, Technical Architecture Spec, Visual Design Spec, and Acceptance Criteria v0.

This document records what was implemented, what was improved beyond the baseline, and confirmation against acceptance criteria.

---

## Summary

**v0 is complete.** All acceptance criteria items are implemented. Several usability and reliability improvements were added without expanding into out-of-scope features (execution, AI, export, multi-branch UI, side connections, mini-map).

**How to run:** serve the project folder over HTTP (ES modules require a local server), e.g.:

```bash
python -m http.server 5173
```

Open `http://127.0.0.1:5173/`.

---

## Acceptance Criteria Checklist

### 1. Project & Persistence

| Criterion | Status | Notes |
|-----------|--------|--------|
| Create a new empty project | **Done** | Top bar **New** (confirms if canvas has content) |
| Save as clean, human-readable JSON | **Done** | Pretty-printed download via **Save** |
| Load project; restore nodes, edges, viewport, headId | **Done** | **Open** file picker; validates shape and syncs id counters |

**Improved:** Autosave to `localStorage` (`nodecode_autosave_v1`) so refresh restores the session. Explicit Save still downloads JSON.

### 2. Nodes

| Criterion | Status | Notes |
|-----------|--------|--------|
| Create node (right-click or double-click) | **Done** | Empty canvas double-click / context menu / sidebar `+` |
| Edit title and body inline | **Done** | Double-click to enter edit mode (select vs edit separated) |
| Move nodes freely (drag) | **Done** | Snap-to-grid on release |
| Collapse / expand (title visible when collapsed) | **Done** | Normal nodes: title in header. **HEAD: badge + note/title remain visible when collapsed** (taller collapsed height) |
| Delete selected node(s) | **Done** | Context menu, Delete/Backspace |
| Duplicate selected node(s) | **Done** | Context menu, Ctrl/Cmd+D |
| HEAD: cyan glow + “HEAD” badge + bottom handle only | **Done** | Strong cyan border/glow; no top handle |

**Improved:** Click empty canvas deselects; Tab from title → body while editing; Shift+Tab reverse.

### 3. Connections

| Criterion | Status | Notes |
|-----------|--------|--------|
| Bottom handle → top handle only | **Done** | Validated in edge model + pointer |
| No side connections | **Done** | No side handles |
| At most one incoming edge | **Done** | Rejected in `createEdge` |
| Cycles prevented | **Done** | BFS cycle check |
| Delete a connection | **Done** | Click edge (wide hit target) |
| Active solid cyan; inactive dotted white | **Done** | Reachability-based styling |

### 4. Head & Active Path

| Criterion | Status | Notes |
|-----------|--------|--------|
| Set eligible node (zero incoming) as HEAD | **Done** | Context menu; ineligible disabled |
| Only one HEAD at a time | **Done** | Single `headId` |
| Reachable nodes active (cyan glow) | **Done** | |
| Unreachable inactive (reduced opacity) | **Done** | |

### 5. Code View

| Criterion | Status | Notes |
|-----------|--------|--------|
| Toggle open/closed | **Done** | Button + Ctrl/Cmd+E |
| Only HEAD-reachable nodes, correct order | **Done** | Topological sort + Y/X tie-break |
| Assembly rules (spacing, optional titles) | **Done** | Titles as `// title`; spacing setting |
| Live updates | **Done** | |
| Read-only | **Done** | |

**Improved:** HEAD settings (⚙ or right-click HEAD) for **single** vs **double** spaced joins between nodes. Resizable panel; “Show titles” toggle.

### 6. Canvas & UI Chrome

| Criterion | Status | Notes |
|-----------|--------|--------|
| Pan and zoom | **Done** | Left-drag empty / middle-drag pan; wheel zoom (cursor-centered) |
| Subtle grid | **Done** | Scales with zoom |
| Left sidebar with tools | **Done** | New node, informational tools, Code View |
| Top bar file tab | **Done** | Rename on double-click; New / Open / Save |

### 7. Keyboard Shortcuts

| Criterion | Status | Notes |
|-----------|--------|--------|
| Delete / Backspace removes selection | **Done** | Skipped while typing in fields |
| Cmd/Ctrl+D duplicates | **Done** | |
| Double-click empty canvas creates node | **Done** | |

**Also:** Ctrl/Cmd+Z undo; Ctrl/Cmd+E Code View; Escape exits edit / closes menus.

### Out of Scope (correctly **not** required)

- Code execution / hot-reload  
- Export to real source files  
- AI generation  
- Multi-branch / merge UI  
- Side connections  
- Nested groups / mini-map  

---

## Architecture (as built)

Matches Technical Architecture Spec module layout:

```
index.html                 # Tokyo Night shell + styles
src/
  main.js                  # Wire-up, render loop, autosave restore
  state.js                 # Single project store + undo + edit mode
  utils.js                 # Geometry, collapsed heights
  model/
    project.js             # Create / load / save / autosave / snap
    node.js                # Node CRUD, id counters
    edge.js                # Edge validation (incoming, cycles, HEAD)
    assembler.js           # Reachability, topo sort, code assembly
    layout.js              # Expand/collapse anti-overlap shifts
  view/
    canvas.js              # Pan, zoom, grid, coordinate transform
    nodeView.js            # Node DOM, HEAD/active/inactive, edit mode
    connectionLayer.js     # SVG edges + temp line
    codeView.js            # Read-only panel + resizer
    ui.js                  # Top bar, sidebar, context menus, HEAD settings
  interaction/
    pointer.js             # Select, drag, connect, deselect, create
    keyboard.js            # Shortcuts
```

**Constraints respected:** plain JS ESM, zero npm/framework/build step, project object as single source of truth.

---

## Improvements Beyond Baseline Spec

| Area | Improvement |
|------|-------------|
| Persistence | `localStorage` autosave + restore on refresh |
| Selection UX | Single-click select/drag; double-click edit; click empty to deselect |
| Editing UX | Tab title → body; Shift+Tab body → title; Escape exits edit |
| HEAD collapsed | Note/title stays visible (58px collapsed vs 36px normal) |
| HEAD emphasis | Stronger cyan border + multi-layer glow |
| Code spacing | Single / double spacing between nodes (HEAD settings) |
| Layout | Expand pushes overlapping nodes down; collapse restores those shifts |
| Pan | Reliable left-drag pan on empty canvas (including over wrapper) |
| Undo | Snapshot undo for structural edits (Ctrl/Cmd+Z) |
| Edges | Wider invisible hit stroke for easier edge selection |
| Load safety | Id counter sync after load (no id collisions) |

---

## Visual Design Alignment

- Tokyo Night Night palette (`#1A1B26`, `#24283B`, `#7DCFFF`, etc.)
- HEAD: cyan glow/border, darker header, **HEAD** badge
- Active path cyan; inactive reduced opacity
- Handles: top + bottom only (HEAD bottom only), half outside node
- Active edges solid cyan; inactive dotted light
- Code View right panel with header

---

## Known Limitations (acceptable for v0)

- One project in memory at a time (file tab is single-file chrome)
- No multi-select of nodes
- Expand/collapse layout only auto-shifts nodes that were recorded as pushed; manual moves after expand are not re-optimized
- Autosave is browser-local (not a substitute for Save download if switching machines)
- Requires HTTP server for ES modules (cannot rely on `file://`)

---

## Definition of Done

Per Agent Brief: *v0 is complete when every item in the Acceptance Criteria document is satisfied.*

**Result: complete.** Ready for everyday use as a visual code organizer with live Code View, with polish improvements that stay inside v0 intent.
