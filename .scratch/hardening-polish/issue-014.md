---
title: "Shift-release connection on empty canvas creates and connects node"
status: done
labels: []
legacy_id: "4.14"
phase: 4
depends_on: []
feature: "hardening-polish"
issue: 14
---

# Ticket 4.14 — Shift-release connection on empty canvas creates and connects node

**Required before rebrand (4.9).** Independent of **4.13** and **4.15**, but may share a small create-and-connect helper with **4.15** if both land — keep tickets separate; do not wait on **4.15**.

## Hard Constraints

- Plain JavaScript only. No TypeScript, no React, no React Flow, no large UI frameworks.
- Connection rules unchanged: bottom → top, max one incoming, no cycles, no side handles. Head has bottom handle only.
- **Plain** connection drag released on empty canvas must still **cancel** (no create) so users can change their mind or rearrange before connecting.
- Create-on-empty is gated by **Shift held at release** (or clearly held for the create intent during the connect gesture). Do not make plain empty-release auto-create in v0.1.
- Personalized keybindings / a settings toggle for this behavior are **out of scope for v0.1** (future work).
- Single source of truth = project object.
- Do not implement out-of-scope v0.1 features.

## Goal of this ticket only

When the user is **dragging a connection from a handle** and releases on **empty canvas while holding Shift**, create a new node at the drop position and wire it automatically to the node being connected from:

1. User starts a connection from a handle (existing handle drag).
2. Drags the temp edge over empty canvas (not over a valid opposite handle).
3. Releases with **Shift held** → new node appears at snap-to-grid drop position, edge is created, selection focuses the new node so the user can edit next.
4. Releases **without** Shift on empty → no node, no edge (cancel), same as today.
5. Release on a valid opposite handle still connects existing nodes only (Shift does not invent a second node).

## Gesture (locked for v0.1)

**Connect handle drag → hold Shift → release left button on empty canvas → create node + connect.**

- Direction follows the handle started from:
  - From **bottom** handle → new node is the **target** (source → new).
  - From **top** handle → new node is the **source** (new → current), unless product rules forbid (Head has no top; refuse with toast).
- Invalid creates (would violate max-one-in/out, cycle, Head-as-target, etc.) show a toast and create nothing.

## Acceptance criteria

- [x] Connection drag + **Shift** + release on empty canvas creates one new node at the release position (grid-snapped) and one valid edge to/from the connect origin per handle direction rules above.
- [x] Connection drag + release on empty **without** Shift does **not** create a node or edge.
- [x] Connection drag + release on a valid opposite handle still performs normal connect only (no extra node), with or without Shift.
- [x] New node is selected (and preferably ready to edit body) after successful create-and-connect.
- [x] Head bottom-handle Shift-release create works; Head top-handle remains impossible (no top handle).
- [x] Failed validation leaves the graph unchanged and shows a clear toast reason.
- [x] Undo removes the new node and the new edge (and restores selection reasonably).
- [x] Shift+left-drag marquee on empty canvas (no connect in progress) is unchanged.
- [x] Double-click empty canvas create node remains available and separate from this gesture.

## Implementation notes (context for agents)

- `finishConnection` currently returns early when the pointer is not on a handle — empty release is a no-op; that is the right seam for Shift-gated create.
- Reuse existing create-node and `tryConnect` paths so validation and undo stay consistent.
- If a shared “create node + connect” helper is introduced, keep it small; **4.15** may reuse it later but this ticket must ship standalone.
- Do not bind create-on-empty to plain release “like other node graphs” — product choice for v0.1 is Shift-gated so users can abort connect freely.

## Completion notes

- **`doCreateAndConnectFromHandle(fromNodeId, handleType, x, y)`** in state: single undo frame, create free node + edge via `createEdge` / `getConnectError`, select + body edit on the new node. Pre-checks origin out/in capacity before allocating a node.
- **`finishConnection`**: valid opposite handle on a *different* node → `tryConnect` only. Otherwise Shift-create intent → create-and-connect. Plain release cancels.
- **Shift reliability fix:** do not rely on `mouseup.shiftKey` alone. Arm `connectCreateArmed` if Shift is down at handle grab, pressed during the connect drag (`keydown` / `mousemove`), or held at release (`shiftKeyHeld` + `getModifierState('Shift')`). Early Shift key-up before mouseup still creates once armed.
- Empty-canvas check no longer blocks `[data-node-id]` (container wells / near-misses were silent no-ops). Only UI chrome panels refuse create.
- Toast on success (“Node created”) and on validation failure.
- Verify: `node scripts/verify-assembly-4.14.mjs`

## Do not

- Do not add a settings UI or rebindable shortcut for this gesture in v0.1.
- Do not auto-create on non-Shift empty release.
- Do not change multi-select nest (**4.13**) or keyboard spawn (**4.15**) in this ticket.
- Do not invent side handles or multi-output edges.
- Do not pull rebrand (**4.9**) work here.

## Done when

A user can pull a connection into empty space, hold Shift, release, and get a new connected node — while plain empty release still cancels the connect.
