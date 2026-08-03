---
title: "Rebrand product name NodeCode → NodePad"
status: open
labels:
  - ready-for-agent
legacy_id: "4.9"
phase: 4
depends_on:
  - "4.11"
  - "4.12"
feature: "hardening-polish"
issue: 9
---

# Ticket 4.9 — Rebrand product name NodeCode → NodePad

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- **Naming / branding only** for this ticket — do not change graph model, assembly, or interaction behavior except where a string is the product name.
- Reasons for the rename live in **unshared documents after v0.1**; do not invent product strategy in code comments.
- Single source of truth for UI chrome strings remains the app; keep changes consistent and easy to scan.

## Goal of this ticket only

Rename the **user-facing product** from **NodeCode** to **NodePad** across the v0.1 app chrome and any in-app copy that presents the product name (window/document title, empty states, help-ish labels, default project naming where appropriate, etc.).

Internal repo path, historical doc filenames under `NodeCode_*`, and git history do **not** require a full filesystem rename in this ticket unless a visible string still says “NodeCode” to the end user.

## Acceptance criteria

- [ ] User-visible product name is **NodePad** (not NodeCode) in the running app chrome and primary empty/help copy.
- [ ] Document title / tab label (browser) reflects NodePad when the app is open.
- [ ] No functional regression: create/load/save, Heads, assembly, and canvas behavior unchanged aside from branding strings.
- [ ] Ticket stays in **Phase 4 (hardening-polish)** timing — not pulled ahead of Phase 3 document-type work.

## Blocked by

- **4.11** Container-chain disconnect drops active path — must be done first.
- **4.12** Restore insert node onto connection by drag — must be done first.
- Connection integrity bugs ship before the public rename.

## Do not

- Do not rewrite product specs under `.scratch/v0.1-reference/` unless a maintainer asks (historical “NodeCode v0.1” docs may keep the old name).
- Do not rename the git repo or mass-rename every historical `NodeCode_*` doc file as a drive-by.
- Do not change domain language for **Head**, **container**, **Code View**, etc., except the product name itself.
- Do not implement post-v0.1 features described only in unshared docs.

## Done when

A user opening the app clearly sees **NodePad** as the product name with no accidental “NodeCode” left in primary UI chrome.
