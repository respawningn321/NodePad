---
title: "GitHub README + maintainer project definition pack (publish last)"
status: open
labels:
  - ready-for-agent
  - needs-info
legacy_id: "4.10"
phase: 4
depends_on:
  - "ALL_OTHER_V0_1_TICKETS"
feature: "hardening-polish"
issue: 10
---

# Ticket 4.10 — GitHub README + maintainer project definition pack (publish last)

## Hard Constraints

- Plain JavaScript only for any code paths mentioned; README is Markdown for GitHub.
- **This ticket is implemented last.** Do not start work while any other v0.1 ticket is still open (including tickets added after this one was filed).
- Zero-dependency app story must stay accurate: open `index.html` / static serve — no inventing a build step the app does not have.
- Do not implement new product features under the guise of “docs.”

## Goal of this ticket only

Ship the **public v0.1 entry point** for people who clone the repo and want to run and try the polished app:

1. A solid root **`README.md`** (GitHub-facing) that explains:
   - What the product is (name per rebrand ticket if done: NodePad / NodeCode as actually shipped)
   - How to **run** this version (browser, any static server notes if needed, supported browsers if known)
   - How to **use** the basics: Heads/files, nodes, connections, containers, Code View, save/load
   - What v0.1 is **for** and what is **out of scope**
   - How to report issues / test (lightweight)
2. A **maintainer checklist** (in the ticket comments or a short section of the README / `docs/` note) reminding **you** to provide **relevant files that define the project** before or during this work — product one-pager, screenshots, license choice, demo project JSON, branding assets, etc. Agents must not invent that pack; they wait on or integrate what you supply.

## Blocking rule (strict)

**Blocked by: every other ticket in the v0.1 queue — current and future.**

- `depends_on: ALL_OTHER_V0_1_TICKETS` is intentional, not a legacy id of one ticket.
- If a new issue is added later under `.scratch/`, this ticket remains blocked until that issue is also `done` or `wontfix`.
- Agents: if **any** other issue is still `open` or `in-progress`, **do not claim this ticket**.

## Acceptance criteria

- [ ] Root `README.md` exists and is suitable for a public GitHub landing page for this version.
- [ ] README explains how to run the app with the real zero-dependency workflow.
- [ ] README explains enough usage for a new tester to create a Head, connect nodes, open Code View, and save/load.
- [ ] README states v0.1 scope / non-goals briefly so expectations match the product.
- [ ] Maintainer has provided (or explicitly waived) the **project-defining pack** listed under “Maintainer reminder” — agent documents what was used.
- [ ] No other v0.1 tracker tickets remain open when this ticket is marked done (this is the last closed item).

## Maintainer reminder (you)

Before or while this ticket is worked, **provide** (or mark N/A) relevant materials that define the project, for example:

- [ ] Short product blurb / tagline you want public
- [ ] Preferred product name string for README (NodePad vs interim NodeCode)
- [ ] License decision (MIT, etc.) and any copyright line
- [ ] Optional: screenshot(s) or GIFs for the README
- [ ] Optional: sample `.json` project under `projects/` for “try this”
- [ ] Optional: link to unshared strategy docs **not** required in-repo — only what should be public
- [ ] Anything else you consider “defines the project” for first-time visitors

If materials are missing, leave this ticket in `needs-info` and do not fake marketing copy.

## Blocked by

- **All other current and future v0.1 tickets** until they are `done` or `wontfix`
- Human project-definition pack where marked `needs-info`

## Do not

- Do not start this ticket mid-queue to “get the README out early.”
- Do not implement features, translators, or rebrand work here (those are separate tickets).
- Do not commit private/unshared strategy documents into the public README without your explicit say-so.

## Done when

The repo’s public face is a clear README for running and using the polished v0.1 build, every other tracker ticket is closed, and your project-definition materials have been incorporated or waived.
