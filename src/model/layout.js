/**
 * Expand / collapse layout — push nodes apart on expand, restore on collapse
 */

import { snapToGrid, GRID } from './project.js';
import { isHeadNode } from './node.js';
import { getNodeVisualHeight } from '../utils.js';

const GAP = GRID; // 20px breathing room between nodes

function overlapsX(a, b) {
  return (
    a.position.x < b.position.x + b.width &&
    a.position.x + a.width > b.position.x
  );
}

/**
 * After expanding a node (collapsed → open), push overlapping nodes down
 * and remember the deltas so collapse can reverse them.
 */
export function pushNodesForExpand(project, nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || node.collapsed) return;

  // Reverse any previous push first (re-expand / re-layout)
  reverseExpandPushes(project, node);

  const expandedH = node.height || 160;
  const beforeY = new Map(project.nodes.map(n => [n.id, n.position.y]));

  // Multi-pass: keep pushing Y-overlapping, X-overlapping nodes that sit below
  // the expanded node until the column is stable.
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 40) {
    changed = false;
    const sorted = [...project.nodes].sort(
      (a, b) => a.position.y - b.position.y || a.position.x - b.position.x
    );

    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      // Only propagate from the expanded node and nodes below it in the same column
      if (a.id !== nodeId && a.position.y < node.position.y) continue;
      if (a.id !== nodeId && !overlapsX(node, a)) continue;

      const aIsHead = isHeadNode(project, a);
      const aBottom = a.position.y + getNodeVisualHeight(a, aIsHead) + GAP;

      for (let j = 0; j < sorted.length; j++) {
        if (i === j) continue;
        const b = sorted[j];
        if (b.id === nodeId) continue;
        if (!overlapsX(a, b)) continue;
        // Only push nodes at or below the expanded node
        if (b.position.y < node.position.y) continue;

        const bIsHead = isHeadNode(project, b);
        if (b.position.y < aBottom && b.position.y + getNodeVisualHeight(b, bIsHead) > a.position.y) {
          const targetY = snapToGrid(aBottom);
          if (targetY > b.position.y) {
            b.position.y = targetY;
            changed = true;
          }
        }
      }
    }
  }

  // Record net Y deltas for collapse restore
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
