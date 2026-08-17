# NodePad projects

Save your `.json` project files in this folder.

On first **Save** or **Open**, the browser will ask you to pick a folder — choose **this** `projects` directory. NodePad remembers it, so later saves overwrite the same file here instead of downloading to your Downloads folder.

Requires a Chromium browser (Chrome, Edge, Brave) for in-place save. Firefox falls back to download.

Project files use on-disk `version` **2**. v0.2 added optional Plans fields that load with safe defaults when missing (`contextLayerVisible` false; `node.layer` / `edge.layer` document; `edge.role` path), so older v0.1 saves still open. This folder is for the graph JSON — use **Export document** in Document View for the assembled file. See `RELEASE.md`.
