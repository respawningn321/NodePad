# NodePad

**A lightweight visual structuring tool that turns planning into clean, usable documents.**

NodePad (formerly prototyped as NodeCode) makes structure visible, editable, and shareable — without a heavy framework or a new visual programming language. The graph *is* the plan, and the plan produces real, readable files: Plain Text, JSON, YAML, or Markdown.

> Give people a clean visual way to structure work so that both humans and smaller models can operate more reliably — while still producing normal, readable documents and files.

---

## What it is (v0.1)

| You get | You do not get (by design) |
|--------|----------------------------|
| Free-form canvas of content nodes | A full IDE, debugger, or git client |
| **Heads** = files with a document type | Microsoft Word / print layout |
| Connections that define document order | n8n-style automation pipelines |
| **Containers** for hierarchy and indentation | Hundreds of micro-operation nodes |
| Live **Document View** assembly | Code execution or agent dispatch (later) |
| Zero-dependency browser app | Build tools, npm install, frameworks |

v0.1 is a polished **tester-ready** build: multi-file Heads, containers, typed assembly (Plain / JSON / YAML / Markdown), save/load, and interaction polish. AI hand-off and agent workflows are intentionally out of scope for this version.

---

## Requirements

- A modern browser (**Chrome, Edge, or Brave** recommended)
- **One** of Node.js or Python 3 on the machine that *launches* the app (only needed to start a local static server)
- No install of npm packages or frameworks for day-to-day use of NodePad itself

**Save note:** In-place overwrite of project `.json` files uses the File System Access API (Chromium). Firefox can open/save via download fallback.

---

## Install & run

There is nothing to compile. Clone the repo, then use **one-step launch**.

### One-step launch (recommended)

From the repo root, start a local static server and open your **default browser**:

**Windows** — double-click `launch.cmd`, or in a terminal:

```bat
launch.cmd
```

**macOS / Linux**:

```bash
chmod +x launch.sh   # once
./launch.sh
```

Or call a runtime directly:

```bash
node scripts/launch.mjs
# or
python scripts/launch.py
```

The launcher prefers Node, then Python 3. If neither is available it prints what to install (or how to serve manually) and exits with an error.

**Leave the terminal open** while you use NodePad. Closing the browser tab does **not** stop the server — when you are done, press **Ctrl+C** in that terminal (then you can close the window).

No build step. No `npm install` required for the app itself.

### Alternatives

**Open the file directly** (may fail if the browser blocks ES modules from `file://`):

1. Clone or download this repository.
2. Open `index.html` in a Chromium browser.

**Manual static server** (if you prefer not to use the launcher):

```bash
# Python 3
python -m http.server 8080

# or Node (if you already have it)
npx --yes serve -l 8080
```

Then visit `http://localhost:8080`.

---

## Quick start (how to use)

### 1. Create a file (Head)

- Right-click empty canvas → **New Head / New File**
- A **Head** is file config only: it never appears as text in Document View
- On the Head, set **document type**: Plain Text, JSON, YAML, or Markdown
- Use the Head gear (⚙) for residual settings (spacing, indent, JSON layout, etc.)

Only one Head is **active** at a time. Right-click a Head → **Set as active**, or switch via Document View tabs.

### 2. Add content nodes

- **Double-click** empty canvas, or **right-click** → New node, or use the **+** sidebar button
- **Double-click** a node to edit title and body
- **Escape** leaves edit mode

### 3. Connect structure

Document order follows **top → bottom** edges from the active Head:

- Drag from a bottom handle to a top handle
- Multi-select nodes → right-click **Connect** (or chain / spatial connect options)
- Drag a handle, hold **Shift**, release on empty canvas → create a node and connect it
- Hover an edge → scissor icon → click to disconnect

Only nodes **reachable** from the active Head appear in Document View (active path).

### 4. Containers & hierarchy

- Right-click a node → **Set as container**, or drag nodes onto a container
- Containers group children and can drive indentation in assembly
- Collapse/expand on the container; toggle **Apply indentation** when you want a pure visual group
- Multi-select → **Group** or **To File** (wraps selection in a container or new Head)

### 5. Document View

- Top bar **Document View** or **Ctrl/Cmd+E**
- Live assembled output for the active Head’s type
- Browser-style **tabs** when you have multiple Heads open
- Validation indicators for structured types (JSON / YAML) when output is invalid

### 6. Save & open projects

- **Save** / **Open** in the top bar — projects are `.json` graph files
- On first save/open, pick a folder (the repo’s `projects/` directory is a good default)
- Chromium can overwrite the same file in place; see `projects/README.md`
- Double-click the project name in the top bar to rename

---

## Canvas & keyboard cheat sheet

| Action | How |
|--------|-----|
| Pan | Drag empty canvas |
| Marquee select | **Shift+drag** empty canvas |
| Multi-select | **Ctrl/Cmd+click** |
| Edit node | Double-click node |
| Next connected node while editing | **Ctrl/Cmd+Enter** |
| Delete selection | **Delete** / **Backspace** |
| Duplicate | **Shift+Ctrl/Cmd+D** |
| Undo | **Ctrl/Cmd+Z** |
| Redo | **Ctrl/Cmd+Shift+Z** or **Ctrl+Y** |
| Toggle Document View | **Ctrl/Cmd+E** |
| Unparent from container | **Shift+drag** selection outside container, release |

---

## Project layout (public surface)

```
index.html          # App shell + styles
src/                # Plain ES modules (model, view, interaction)
projects/           # Suggested folder for your .json saves
README.md           # This file
```

Zero external runtime dependencies. Tokyo Night visual theme.

---

## Goals (why this exists)

Most visual tools either become a thicket of micro-nodes or drift apart from the real documents they describe. NodePad aims to:

1. **Structure without complexity** — relationships and hierarchy you can see
2. **Plan and document as one activity** — the graph assembles into the file
3. **Stay lean** — no heavy UI frameworks; suitable next to local AI tools
4. **Progressive disclosure** — overview (collapse) and detail in the same system

**Not goals for v0.1:** replacing your IDE, Word, automation platforms, or inventing a full visual programming language. The product meets existing tools in the middle and emits ordinary files.

Longer-term direction (not this release): richer metadata side channels, “send node to agent” packages, and optional extensibility — always with the human as architectural authority.

---

## Reporting issues & testing

This is a **v0.1** release for hands-on testing.

When filing a bug or feedback, please include:

- Browser and OS
- Steps to reproduce
- Whether the issue is on the canvas, assembly (Document View), or save/load
- A project `.json` if you can share one (strip anything private)

Feature ideas for agents, import-from-codebase, and deep extensibility are post-v0.1 — still welcome as notes, but out of scope for this ship.

---

## License

License file not yet published with this repository. All rights reserved until a license is added by the maintainer. If you need terms for redistribution, open an issue or contact the repo owner.
