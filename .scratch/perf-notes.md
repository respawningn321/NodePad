# Performance notes — ticket 4.6

Target scale: **~100–200 nodes / edges**. Pan, zoom, select, drag, and Code View refresh must stay usable (no multi-second freezes). No new dependencies.

## Hot paths profiled

| Path | Before | Cost shape |
|------|--------|------------|
| `getReachableNodes` | For each BFS node, scan **all** edges | O(V·E) |
| `connectedChildrenOf` | Scan all edges per container | O(E) per container |
| `renderAll` | Called `getReachableNodes` **3×** (nodes, edges, assemble) | 3× BFS |
| `renderAllNodes` nest sort | `project.nodes.find` per parent step, per sort compare | ~O(n²) |
| `isHiddenByCollapse` | Walk parent chain per node, twice per render | O(n·depth) ×2 |
| Typing (`onContentChange`) | Full edge SVG rebuild + full `assemble` every keystroke | DOM thrash |

## Changes applied (low-risk only)

1. **Adjacency-list BFS** in `getReachableNodes` / `connectedChildrenOf` → O(V+E).
2. **Single reachability pass** in `renderAll`, shared with `renderAllNodes`, `renderEdges`, and `assemble` / `updateCodeView`.
3. **Parent map + depth cache** + one-shot hidden-id set in `renderAllNodes`.
4. **Debounced Code View** while typing (120ms); **rAF-coalesced** edge rebuilds on light content updates.
5. Selection still uses `updateSelectionStyles` (no full node rebuild) — unchanged.

## Measurement (logic only, Node)

```text
node scripts/verify-assembly-4.6.mjs
```

Typical on a modest machine (150 nodes, ~100+ edges, 40 runs):

- `getReachableNodes` avg well under 5ms
- `assemble` avg well under 40ms
- Budgets in the verify script: reach &lt; 15ms avg, assemble &lt; 80ms avg

DOM paint / pan / drag are not timed in CI (browser-only). Manual check: open a large autosaved graph, pan/zoom, multi-select, edit a body — Code View should lag slightly while typing then catch up; canvas should stay interactive.

## Explicitly not done

- Virtualized canvas / React Flow
- Partial node DOM patching beyond selection styles
- Optimizing for thousands of nodes
