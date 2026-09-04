/**
 * Expand / collapse layout — push nodes apart on expand, restore on collapse.
 *
 * Hierarchy-aware: only same-parent peers are layout participants. Nested
 * children are never shoved independently (that ejected them from containers).
 * When a peer moves, its whole subtree moves with translateSubtree.
 */

import { isHeadNode } from './node.js';
import { getNodeVisualHeight } from './portGeometry.js';
import { getDescendantIds } from './hierarchy.js';
import { snapToGrid, GRID, translateSubtree } from './containerGeometry.js';

const GAP = GRID; // 20px breathing room between nodes

function overlapsX(a, b) {
  return (
    a.position.x < b.position.x + b.width &&
    a.position.x + a.width > b.position.x
  );
}

function parentKey(node) {
  return node.parentId || null;
}

/**
 * After expanding a node (collapsed → open), push overlapping peer nodes down
 * and remember the deltas so collapse can reverse them.
 */
export function pushNodesForExpand(project, nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || node.collapsed) return;

  // Reverse any previous push first (re-expand / re-layout)
  reverseExpandPushes(project, node);

  const myParent = parentKey(node);
  const myDescendants = new Set(getDescendantIds(project, nodeId));

  /** Peers share the same parent; never include self or nested descendants. */
  function isPeer(n) {
    if (!n || n.id === nodeId) return false;
    if (myDescendants.has(n.id)) return false;
    return parentKey(n) === myParent;
  }

  const beforeY = new Map(project.nodes.map(n => [n.id, n.position.y]));

  // Multi-pass among peers only until the column is stable
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 40) {
    changed = false;

    const peers = project.nodes.filter(n => n.id === nodeId || isPeer(n));
    peers.sort(
      (a, b) => a.position.y - b.position.y || a.position.x - b.position.x
    );

    for (let i = 0; i < peers.length; i++) {
      const a = peers[i];
      // Only propagate from the expanded node and peers below it in the same column
      if (a.id !== nodeId && a.position.y < node.position.y) continue;
      if (a.id !== nodeId && !overlapsX(node, a)) continue;

      const aIsHead = isHeadNode(project, a);
      const aBottom = a.position.y + getNodeVisualHeight(a, aIsHead) + GAP;

      for (let j = 0; j < peers.length; j++) {
        if (i === j) continue;
        const b = peers[j];
        if (b.id === nodeId) continue;
        if (!isPeer(b)) continue;
        if (!overlapsX(a, b)) continue;
        // Only push peers at or below the expanded node
        if (b.position.y < node.position.y) continue;

        const bIsHead = isHeadNode(project, b);
        const bH = getNodeVisualHeight(b, bIsHead);
        if (b.position.y < aBottom && b.position.y + bH > a.position.y) {
          const targetY = snapToGrid(aBottom);
          const dy = targetY - b.position.y;
          if (dy > 0) {
            // Move peer + its nested children together so containers stay intact
            translateSubtree(project, b.id, 0, dy);
            changed = true;
          }
        }
      }
    }
  }

  // Record net Y deltas for collapse restore (every node that moved, incl. nested)
  const pushes = [];
  for (const other of project.nodes) {
    if (other.id === nodeId) continue;
    const prev = beforeY.get(other.id);
    if (prev == null) continue;
    const dy = other.position.y - prev;
    if (dy > 0) pushes.push({ id: other.id, dy });
  }
  node.expandPushes = pushes;
}

/**
 * When collapsing, reverse the pushes recorded on expand (close the gap).
 * Applies per-node recorded dy (already includes nested moves from expand).
 */
export function reverseExpandPushes(project, nodeOrId) {
  const node =
    typeof nodeOrId === 'string'
      ? project.nodes.find(n => n.id === nodeOrId)
      : nodeOrId;
  if (!node || !Array.isArray(node.expandPushes) || node.expandPushes.length === 0) {
    if (node) node.expandPushes = null;
    return;
  }

  for (let i = node.expandPushes.length - 1; i >= 0; i--) {
    const { id, dy } = node.expandPushes[i];
    const other = project.nodes.find(n => n.id === id);
    if (other && dy) {
      other.position.y = snapToGrid(other.position.y - dy);
    }
  }
  node.expandPushes = null;
}

/** Measure expanded height from DOM (if available) */
export function measureNodeHeightFromDom(nodeId) {
  const nodeEl = document.querySelector(`[data-node-id="${nodeId}"] > .node`);
  if (!nodeEl) return null;
  return nodeEl.offsetHeight || null;
}

export { GAP };
