# NodePad projects

Save your `.nodepad` project files in this folder (Open still accepts `.json`).

On first **Save** or **Open**, the browser will ask you to pick a folder — choose **this** `projects` directory. NodePad remembers it, so later saves overwrite the same file here instead of downloading to your Downloads folder.

Requires a Chromium browser (Chrome, Edge, Brave) for in-place save. Firefox falls back to download.

Project files use on-disk `version` **3**. v2 `.json` files still open with safe defaults (`contextLayerVisible` false; `node.layer` / `edge.layer` document; `edge.role` path). This folder is for the graph JSON — use **Export document** in Document View for the assembled file. See `RELEASE.md`.
