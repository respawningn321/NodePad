# NodePad

**A lightweight visual structuring tool that turns planning into clean, usable documents.**

NodePad makes structure visible, editable, and shareable — without a heavy framework or a new visual programming language. The graph *is* the plan, and the plan produces real, readable files: Plain Text, JSON, YAML, or Markdown.

> Give people a clean visual way to structure work so that both humans and smaller models can operate more reliably — while still producing normal, readable documents and files.

**This is v0.2.** Release notes, project-format notes, the Decisions §7 sign-off, and the cut list are in [`RELEASE.md`](RELEASE.md).

---

## What it is (v0.2)

| You get | You do not get (by design) |
|--------|----------------------------|
| Free-form canvas of content nodes | A full IDE, debugger, or git client |
| **Heads** = files with a document type | Microsoft Word / print layout |
| Connections that define document order | n8n-style automation pipelines |
| **Containers** for hierarchy and indentation | Hundreds of micro-operation nodes |
| Live **Document View** assembly | Live agent, model, or MCP send |
| **Export** / **Copy** of the assembled document | Branches, CSV/table view, Folder node |
| **Plan Nodes** (notes on a hidden-by-default layer) | Plans leaking into Document View or export |
| **Copy package** / **Download package** (plain text) | Whole-Head or whole-project packages |
| Zero-dependency browser app | Build tools, npm install, frameworks |

v0.2 is for **personal daily use** and a **mail-room** story: structure the work, attach Plans, export a real file, or copy a selection-scoped package and paste it into a chat yourself. There is no “send to agent” button.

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

It listens on **port 5513** by default so it does not collide with tools that already use 8080 (for example a local Ollama HTTP proxy). Override with `launch.cmd --port 9000` or `set NODEPAD_PORT=9000`. If the preferred port is busy, it tries the next ones.

**Leave the terminal open** while you use NodePad. Closing the browser tab does **not** stop the server — when you are done, press **Ctrl+C** in that terminal (then you can close the window).

No build step. No `npm install` required for the app itself.

### Alternatives

**Open the file directly** (may fail if the browser blocks ES modules from `file://`):

1. Clone or download this repository.
2. Open `index.html` in a Chromium browser.

**Manual static server** (if you prefer not to use the launcher):

```bash
# Python 3
python -m http.server 5513

# or Node (if you already have it)
npx --yes serve -l 5513
```

Then visit `http://localhost:5513`.

---

## Quick start (how to use)

An empty project shows a **Start here** card (create a Head, add nodes, open Document View). Dismiss it, or it hides once you add a node. Pan, double-click, and right-click still work around it.

### 1. Create a file (Head)

- Right-click empty canvas → **New Head / New File**
- A **Head** is file config only: it never appears as text in Document View
- On the Head, set **document type**: Plain Text, JSON, YAML, or Markdown
- Use the Head gear (⚙) for **Head assembly settings** (spacing, indent, JSON layout, and similar)

Only one Head is **active** at a time. Right-click a Head → **Set as active**, or switch via Document View tabs.

### 2. Add content nodes

- **Double-click** empty canvas, or **right-click** → New node, or use the **+** sidebar button
- **Double-click** a node to edit title and body
- **Escape** leaves edit mode

### 3. Connect structure

Document order follows **top → bottom** edges from the Active Head:

- Drag from a bottom handle to a top handle
- Multi-select nodes → right-click **Connect** (or chain / spatial connect options)
- Drag a handle, hold **Shift**, release on empty canvas → create a node and connect it
- Hover an edge → scissor icon → click to disconnect

Only nodes **reachable** from the Active Head on the document path appear in Document View (Active path).

### 4. Containers & hierarchy

- Right-click a node → **Set as container**, or drag nodes onto a container
- Containers group children and can drive indentation in assembly
- Collapse/expand on the container; toggle **Apply indentation** when you want a pure visual group
- Multi-select → **Group** (regular container) or **To File** (promote a Head to a sealed File, or mint one)

### 5. Document View

- Top bar **Document View** or **Ctrl/Cmd+E**
- Live assembled output for the Active Head’s type
- Browser-style **tabs** when you have multiple Heads open
- Validation indicators for structured types (JSON / YAML) when output is invalid

### 6. Save & open projects

- Sidebar **⚙ Settings** → **New / Open / Save**, or **Ctrl/Cmd+S** / **Ctrl/Cmd+O**
- Projects are `.json` graph files (not the assembled document)
- On first save/open, pick a folder (the repo’s `projects/` directory is a good default)
- Chromium can overwrite the same file in place; see `projects/README.md`
- Double-click the project name in the top bar to rename
- The top-bar status is **disk** save state. Browser autosave is separate and does not replace Save.

### 7. Settings, shortcuts, and framing

- Sidebar **⚙** opens Settings: New / Open / Save, keyboard shortcuts, **Show plans**, and **Show plans on new projects**
- **Ctrl/Cmd+/** opens the shortcuts list
- Sidebar **Frame** fits the selection, or the Active path, or visible nodes
- Sidebar **Tidy** auto-organizes document nodes (selection, or the Active path): align stacks and Group container rows, even spacing. Plans stay put.

---

## Export the assembled document

**Export document** writes the **currently assembled Document View** for the Active Head as a real file. It is not Save project (the graph `.json`).

1. Set the Active Head and open **Document View**.
2. Click **Export document** in the Document View header.
3. The file body matches what Document View shows. The extension follows the Head’s document type (`.txt`, `.json`, `.yaml`, `.md`).
4. Chromium can pick a save location; other browsers download the file.

**Copy document** (same header) copies that full assembled text to the clipboard. Selecting text inside the panel still copies the selection.

Plans never appear in Document View, so they never appear in export or copy.

---

## Plans

**Plan Nodes** are notes on the **Context layer**. They have a title and body like document nodes, use an orange/yellow treatment, and **never** join Document View, export, or the Active path.

- Plans are **hidden by default** on new projects. The canvas then behaves like a document editor.
- **Show plans** in the top bar (also in Settings) shows or hides the whole layer. The choice is saved on the project.
- Create a Plan from the sidebar **P** button or right-click empty canvas → **New Plan**. Creating a Plan turns Show plans on so the first Plan is never locked off.
- Edit, move, and delete Plans like other nodes. Deleting a Plan removes it and its attach/link lines.
- Deleting a **document** node **detaches** its Plans (the Plans stay). Moving a document node keeps attachments.

### Attach and link

- **Attach** is Plan → document (“this note is about that unit”). Many Plans can attach to one node; one Plan can attach to many nodes.
- Drag the orange diamond **side** handles (not the cyan top/bottom path handles), or multi-select a Plan and a document node → right-click **Attach Plan**.
- Attach lines look different from document path edges. Top/bottom handles stay path-only.
- **Link** is Plan ↔ Plan, free-form. Drag between Plans, or multi-select Plans → **Link Plans**. Links never join Document View or packages.

---

## Copy or download a package

A **package** is a selection-scoped plain-text hand-off you can paste into a chat as if you wrote the request. It is **not** Export document, **not** Save project, and it does **not** send anything to an agent.

1. Select a **document** node or Container (not empty canvas).
2. Right-click → **Copy package** or **Download package**.
3. No selection → a toast asks you to select something. Nothing is dumped by default.

What goes in the text:

| Section | Contents |
|---------|----------|
| Instruction | A short “work on the following unit” line |
| Goal / purpose | Owning Head title + content when the selection sits on a document path; otherwise an explicit “no file (Head)” |
| Document | Assembled text for **that node**, or for a Container’s document subtree — same translators as Document View |
| Notes / context | Plans with a **direct attach** to that unit (for a Container: the container or any descendant). If none: `No plan notes attached` |

**Never included:** Plan↔Plan neighbors, other Heads, the rest of the Active path, or the whole project.

Download name: `package-<project>-<node>.txt` (sanitized).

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
| Save project | **Ctrl/Cmd+S** |
| Open project | **Ctrl/Cmd+O** |
| Toggle Document View | **Ctrl/Cmd+E** |
| Show shortcuts | **Ctrl/Cmd+/** |
| Unparent from container | **Shift+drag** selection outside container, release |
| Frame useful work | Sidebar **Frame** |

Shortcuts are ignored while typing in a title or body field.

---

## Project files (format)

Projects are human-readable JSON. The on-disk `version` field is **2** (same number as late v0.1). v0.2 added optional fields with safe defaults:

- `contextLayerVisible` (default `false`)
- `node.layer` (`"document"` or `"context"`; missing → document)
- `edge.layer` and `edge.role` (`path` / `attach` / `link`; missing → document path)

Older v0.1 files open without a migration step. Pre-v0.1 files still migrate (`headId` → `activeHeadId`). Details: [`RELEASE.md`](RELEASE.md).

---

## Project layout (public surface)

```
index.html          # App shell + styles
src/                # Plain ES modules (model, view, interaction)
projects/           # Suggested folder for your .json saves
RELEASE.md          # 0.2 notes, schema, cut list, §7 sign-off
README.md           # This file
```

Zero external runtime dependencies. Tokyo Night visual theme.

---

## Goals (why this exists)

Most visual tools either become a thicket of micro-nodes or drift apart from the real documents they describe. NodePad aims to:

1. **Structure without complexity** — relationships and hierarchy you can see
2. **Plan and document as one activity** — the graph assembles into the file
3. **Stay lean** — no heavy UI frameworks; suitable next to local AI tools
4. **Progressive disclosure** — overview (collapse) and detail in the same system; Plans stay off the document until you ask

**Not goals for v0.2:** replacing your IDE, Word, or automation platforms; inventing a visual programming language; connecting to live agents. The product meets existing tools in the middle, emits ordinary files, and lets you carry a small package into a chat yourself.

Work intentionally cut from 0.2 (0.1.5+ polish, 0.3+ live send, structural power features) is listed in [`RELEASE.md`](RELEASE.md) so it is not mistaken for forgotten work.

---

## Reporting issues & testing

This is a **v0.2** release for personal daily use.

When filing a bug or feedback, please include:

- Browser and OS
- Steps to reproduce
- Whether the issue is on the canvas, assembly (Document View), Plans/package, or save/load
- A project `.json` if you can share one (strip anything private)

Feature ideas for live agents, import-from-codebase, and deep extensibility are post-v0.2 — still welcome as notes, but out of scope for this ship.

---

## License

License file not yet published with this repository. All rights reserved until a license is added by the maintainer. If you need terms for redistribution, open an issue or contact the repo owner.
