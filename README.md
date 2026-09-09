# NodePad

**A lightweight visual structuring tool that turns planning into clean, usable documents.**

NodePad makes structure visible, editable, and shareable — without a heavy framework or a new visual programming language. The graph *is* the plan, and the plan produces real, readable files: Plain Text, JSON, YAML, Markdown, or **Code**.

> Give people a clean visual way to structure work so that both humans and smaller models can operate more reliably — while still producing normal, readable documents and files.

**This is v0.3-test**, a **friends / testers** drop — not a public launch. Empty-state onboarding is enough (no tracked sample project in this drop). How-to is this file; the shipped set and cut list are in [`RELEASE.md`](RELEASE.md).

---

## What it is (v0.3-test)

| You get | You do not get (by design) |
|--------|----------------------------|
| Free-form canvas of content nodes | A public product launch or marketing site |
| **Heads** = files with a document type, including **Code** (`js` / `html` / `css` / `python`) | A full IDE, debugger, git client, or syntax highlighter |
| Connections that define document order, plus **Flow ports** on Group containers | n8n-style automation pipelines |
| **Containers** (Group / File wells) for hierarchy and indentation | **Folder** node, branches, CSV / table view |
| Live **Document View** assembly with slot editing | Microsoft Word / print layout |
| **Export** / **Copy** of the assembled document | Whole-Head or whole-project packages |
| **Plan Nodes** on a hidden-by-default layer | Plans leaking into Document View, Export, or Copy document |
| **Package View** (mail room): preview, Copy/Download, Paste reply, Accept / Reject / Resend | MCP, an always-on agent, or on-node Send chrome |
| **Send** optional (copy/paste always; Ollama-compatible or Frontier if you configure it) | API keys stored in the project file |
| Sidebar **Tidy**; Settings **PCB routing** (default off) | A new build toolchain or `npm install` |
| Zero-dependency browser app | |

v0.3-test is the **mail-room** loop on one document node at a time: structure the work, attach Plans, export a real file, or send / paste a Package and review the reply in Package View. The human stays architectural authority. Copy-paste Send always works; live Send is opt-in.

---

## Requirements

- A modern browser (**Chrome, Edge, or Brave** recommended)
- **One** of Node.js or Python 3 on the machine that *launches* the app (only needed to start a local static server)
- No install of npm packages or frameworks for day-to-day use of NodePad itself

**Save note:** In-place overwrite of project `.nodepad` files uses the File System Access API (Chromium). Firefox can open/save via download fallback. **Open** still accepts `.json`.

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
- On the Head, set **document type**: Plain Text, JSON, YAML, Markdown, or **Code**
- For **Code**, pick the language on the Head: JavaScript, HTML, CSS, or Python (comment style and export extension follow the language)
- Use the Head gear (⚙) for **Head assembly settings** (spacing, indent, JSON layout, Code language, and similar)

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

**Group containers** also have left/right **Flow ports** for horizontal document path (deep purple lines). Files stay sealed: no path in or out of the File itself. Nested Groups inside a File may Flow-chain. Settings → **Always show flow connection points** (default off); ports still appear while dragging or when connected.

Only nodes **reachable** from the Active Head on the document path appear in Document View (Active path).

### 4. Containers & hierarchy

- Right-click a node → **Set as container**, or drag nodes onto a container
- Containers group children and can drive indentation in assembly
- Collapse/expand on the container; toggle **Apply indentation** when you want a pure visual group
- Multi-select → **Group** (regular container) or **To File** (promote a Head to a sealed File, or mint one)

### 5. Document View

- Top bar **Document View** or **Ctrl/Cmd+E**
- Live assembled output for the Active Head’s type
- **Slot editing:** click a title or body in the panel to edit that node; canvas fields stay in sync. Structural chrome (comment wrappers, JSON `{}` / `[]`, Markdown heading marks) is not editable.
- Browser-style **tabs** when you have multiple Heads open
- Validation indicators for structured types (JSON / YAML) when output is invalid
- Opening Document View closes **Package View** (they share one side panel)

### 6. Save & open projects

- Sidebar **⚙ Settings** → **New / Open / Save / Save As**, or **Ctrl/Cmd+S** / **Ctrl/Cmd+O**
- Projects are `.nodepad` graph files (not the assembled document). Open still accepts `.json`
- On first save/open, pick a folder (the repo’s `projects/` directory is a good default)
- Chromium can overwrite the same file in place; see `projects/README.md`
- Recents live in Settings (app-level, not inside the project file)
- Double-click the project name in the top bar to rename
- The top-bar status is **disk** save state. Browser autosave is separate and does not replace Save

### 7. Settings, shortcuts, Tidy, PCB

- Sidebar **⚙** opens Settings: New / Open / Save / Save As, recents, keyboard shortcuts, **Show plans**, **Show plans on new projects**, **Always show flow connection points**, **Show assembly order**, **PCB routing**, and **Send transport**
- **PCB routing** (default **off**) draws orthogonal fewest-turn connections; off keeps the usual curves. This is an app setting, not a project field
- **Ctrl/Cmd+/** opens the shortcuts list
- Sidebar **Frame** fits the selection, or the Active path, or visible nodes
- Sidebar **Tidy** auto-organizes document nodes (selection, or the Active path): align stacks and Group container rows, even spacing. **Plans stay put.** Edges are not rewritten

---

## Export the assembled document

**Export document** writes the **currently assembled Document View** for the Active Head as a real file. It is not Save project (the graph `.nodepad`).

1. Set the Active Head and open **Document View**.
2. Click **Export document** in the Document View header.
3. The file body matches what Document View shows. The extension follows the Head’s document type (`.txt`, `.json`, `.yaml`, `.md`, or for Code `.js` / `.html` / `.css` / `.py`).
4. Chromium can pick a save location; other browsers download the file.

**Copy document** (same header) copies that full assembled text to the clipboard. Selecting text inside the panel still copies the selection.

**Plans never appear in Document View, Export document, or Copy document.**

---

## Plans

**Plan Nodes** are notes on the **Context layer**. They have a title and body like document nodes, use an orange/yellow treatment, and **never** join Document View, Export document, Copy document, or the Active path.

That invariant is the freeze gate for testers:

1. Create a Plan (sidebar **P**, or right-click empty canvas → **New Plan**).
2. Open **Document View** — the Plan is not in the assembled text.
3. **Export document** and **Copy document** — same clean text; the Plan is not in the file or clipboard.

- Plans are **hidden by default** on new projects. The canvas then behaves like a document editor.
- **Show plans** in the top bar (also in Settings) shows or hides the whole layer. The choice is saved on the project.
- Creating a Plan turns Show plans on so the first Plan is never locked off.
- Edit, move, and delete Plans like other nodes. Deleting a Plan removes it and its attach/link lines.
- Deleting a **document** node **detaches** its Plans (the Plans stay). Moving a document node keeps attachments.

### Attach and link

- **Attach** is Plan → document (“this note is about that unit”). Many Plans can attach to one node; one Plan can attach to many nodes.
- Drag the orange diamond **side** handles (not the cyan top/bottom path handles), or multi-select a Plan and a document node → right-click **Attach Plan**.
- Attach lines look different from document path edges. Top/bottom handles stay path-only. Attach ports are not Flow ports.
- **Link** is Plan ↔ Plan, free-form. Drag between Plans, or multi-select Plans → **Link Plans**. Links never join Document View. In a **Package**, a Linked Plan is included only as **Linked Plans (secondary)** when it is one hop from an already-included Attached Plan (or a Head-attached Plan). Link-of-link is never walked.

---

## Package View (mail room)

A **Package** is a selection-scoped plain-text hand-off for **one document node**. It is **not** Export document and **not** Save project. Preview, Copy, Download, Paste, Send, and review live in **Package View**, not on node chrome. A pending reply may show a small badge on that node.

**Open**

- Top bar **Package View**, or **Shift+Ctrl/Cmd+E**
- Opening Package View closes Document View (one side panel)

**Tabs**

- The strip is the **current document-node selection** plus every **pending review**
- Empty canvas: “Select a document node to package”
- Closing a pending tab without Accept / Reject **does not discard** the reply; select that node again to bring it back
- Accept or Reject closes the review tab. Send / Resend do not

**Copy / Download**

- In Package View: **Copy package**. Context menu on a document node: **Copy package** / **Download package** (same text as the preview)
- No selection → a toast asks you to select something. Nothing is dumped by default
- Download name: `package-<project>-<node>.txt` (sanitized)

**Paste reply / Accept / Reject / Resend**

- **Paste reply** stores a model reply on that node and marks **pending review** (it does not write the node yet)
- While pending: **Accept** writes title/content (you can edit the proposed draft first; undoable), **Reject** writes nothing
- **Resend** appears only when a live transport is configured

**What goes in the text** (headings match the live Package):

| Section | Contents |
|---------|----------|
| Instruction | `Work on the following unit.` |
| **Goal / purpose** | Owning Head title + content, plus Plans **Attached directly to that Head**. If there is no Head: `No file (Head)` |
| **Document** | That **one** selected document node’s own contribution (not its children; a Head/File emits nothing here) |
| **Attached Plans** | Plans attached to that unit (including covering Attach from an ancestor Group onto a leaf). If none: `No plans attached` |
| **Linked Plans (secondary)** | Plans **linked** one hop from a Plan that already shipped above. Not a full graph dump |

Each Plan appears **once**: Head-attached wins (Goal / purpose) over Attached Plans over Linked Plans.

**Never included:** link-of-link, other Heads, the rest of the Active path, Container children in the Document section, or the whole project.

### Send transport

Default path is **copy/paste** (Copy package → your chat → Paste reply). That always works.

Optional live Send is configured in **Settings → Send transport**:

| Choice | What it does |
|--------|----------------|
| Copy-paste only | No **Send to model** button |
| Ollama-compatible | **Send to model** when a model name is set (empty base URL uses `http://127.0.0.1:11434`) |
| Frontier API | **Send to model** when an endpoint is set; API key is a device setting |

**API keys are never stored in the project file.** Project files may remember transport *kind*, model name, and base URL only. Keys live in app settings on this device.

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
| Toggle Package View | **Shift+Ctrl/Cmd+E** |
| Show shortcuts | **Ctrl/Cmd+/** |
| Unparent from container | **Shift+drag** selection outside container, release |
| Frame useful work | Sidebar **Frame** |
| Tidy document nodes | Sidebar **Tidy** |

Shortcuts are ignored while typing in a title or body field.

---

## Project files (format)

Projects are human-readable JSON with on-disk `version` **3**, written as `.nodepad` (Open still accepts `.json`). v2 files open with safe defaults. Do not treat schema 3 as a wall: older graphs load; unknown keys round-trip.

v0.2 additive fields still default the same way when missing:

- `contextLayerVisible` (default `false`)
- `node.layer` (`"document"` or `"context"`; missing → document)
- `edge.layer` and `edge.role` (`path` / `attach` / `link`; missing → document path)

v3 also carries Code Heads, Plan containers, dual-axis / Flow path, side-panel mode, last package / last reply / pending review, and transport kind / model / URL (**never API keys**). Details: [`RELEASE.md`](RELEASE.md).

Browser autosave is separate from disk Save and uses the same load path.

---

## Project layout (public surface)

```
index.html          # App shell + styles
src/                # Plain ES modules (model, view, interaction)
projects/           # Suggested folder for your .nodepad saves
LICENSE             # MIT
RELEASE.md          # 0.3-test notes + preserved 0.2 stamp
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

**Not goals for v0.3-test:** replacing your IDE or Word; a public launch; MCP; inventing a visual programming language. Optional live Send is a transport on the same Package text, not an always-on agent.

Work parked for later (sample project, Folder node, V2 Job package outbound, and similar) is listed in [`RELEASE.md`](RELEASE.md) so it is not mistaken for forgotten work.

---

## Reporting issues & testing

This is a **v0.3-test** drop for **friends / testers**.

When filing a bug or feedback, please include:

- Browser and OS
- Steps to reproduce
- Whether the issue is on the canvas, assembly (Document View), Plans / Package View / Send, or save/load
- A project `.nodepad` if you can share one (strip anything private; there are no keys in project files if you used Settings correctly)

Feature ideas for MCP, import-from-codebase, and deep extensibility are still welcome as notes, but out of scope for this drop.

---

## License

[MIT](LICENSE). See [`LICENSE`](LICENSE) in this repository.
