---
title: "JSON always-visible structural selectors"
status: done
labels: []
legacy_id: "3.11"
phase: 3
depends_on:
  - "3.7"
  - "3.8"
feature: "document-assembly"
issue: 11
priority: high
---

# Ticket 3.11 — JSON always-visible structural selectors

## Hard Constraints

- Plain JavaScript only. Zero new dependencies.
- Selectors only appear when the **active Head** document type is JSON (hide for plain/YAML/Markdown).
- Feel as lightweight and direct as Markdown title/content controls (always-visible on the node, not right-click-only).
- Right-click may remain as a secondary path; do not remove existing toggles without a clear replacement.
- Smart defaults: common case needs little configuration.

## Blocked by

- **3.7** JSON array dual-path (so array mode in the selector maps to real leaf/container behavior)
- **3.8** JSON object dual-path (so object mode maps to title=key / content=value behavior)

## Goal of this ticket only

Add always-visible structural selectors on nodes under a JSON Head:

1. **Object vs Array** (and primitive/scalar if useful as an explicit third mode) — high-frequency choice currently buried in right-click.
2. Wire selectors to the same source of truth used by dual-path assembly (e.g. array flag / structural mode).
3. Changing a selector updates Code View live.
4. Do not clutter the node with low-frequency settings (those wait for cleanup ticket **3.5**).

## Acceptance criteria

- [x] Under a JSON Head, non-Head nodes show lightweight inline selectors for object vs array (and primitive if included).
- [x] Selectors are hidden when active Head is not JSON.
- [x] Choosing array enables dual-path array emission from **3.7**; object enables dual-path object rules from **3.8**.
- [x] Code View updates live on change.
- [x] Right-click path still works or is cleanly superseded without dead UI.
- [x] Plain / YAML / Markdown chrome unchanged.
- [x] No new dependencies.

## Do not

- Do not implement YAML selectors (ticket **3.12**).
- Do not rework Head pretty/compact UI beyond using existing Head settings.
- Do not implement type auto-detection dropdowns for string/number/boolean (out of scope).
- Do not finish residual settings-panel cleanup (ticket **3.5**).

## Done when

JSON structure can be chosen with Markdown-like on-node controls without right-click.

## Completion notes

- `nodeView.js`: `buildJsonStructureRow` — Object {} / Array [] select when active Head is JSON.
- Wired to `setJsonIsArray` (same flag as dual-path + right-click).
- Verify: `node scripts/verify-assembly-3.11.mjs`

