/**
 * Auto-organize — modest align + even spacing on the document layer.
 *
 * Selection if any, else the Active Head’s document connected component.
 * Plans stay put.
 * Vertical stacks and horizontal Group chains tidy toward a top-left anchor
 * with a sub-anchor so unconnected rows/columns do not pack into empty space.
 * Never rewires edges. Clears stale expandPushes so collapse cannot undo it.
 */

import { isHeadNode } from './node.js';
import { isDocumentLayerNode, isDocumentPathEdge } from './layers.js';
import { isFlowPathEdge } from './edge.js';
import { getNodeVisualHeight } from './portGeometry.js';
import {
  GRID,
  DEFAULT_NODE_W,
  snapToGrid,
  translateSubtree,
  fitContainerAndAncestors
} from './containerGeometry.js';

const GAP = GRID;

/**
 * Tidy document-layer node positions. Mutates `project.nodes` only.
 *
 * @param {object} project
 * @param {{ selectedIds?: string[] }} [opts]
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   scope: 'selection'|'active-path'|'document'|'empty',
 *   moved: number,
 *   ids: string[]  layout roots (parent not also in the tidy set)
 * }}
 */
export function autoOrganize(project, opts = {}) {
  if (!project || !Array.isArray(project.nodes)) {
    return { ok: false, reason: 'empty', scope: 'empty', moved: 0, ids: [] };
  }

  const picked = pickTidyNodes(project, opts.selectedIds);
  if (!picked.nodes.length) {
    return {
      ok: false,
      reason: 'empty',
      scope: picked.scope,
      moved: 0,
      ids: []
    };
  }

  const targetSet = new Set(picked.nodes.map((n) => n.id));
  const roots = picked.nodes.filter(
    (n) => !n.parentId || !targetSet.has(n.parentId)
  );
  if (!roots.length) {
    return {
      ok: false,
      reason: 'empty',
      scope: picked.scope,
      moved: 0,
      ids: []
    };
  }

  const before = snapshotPositions(project);
  const adj = adjacencyAmong(project, roots);
  for (const component of connectedComponents(roots, adj)) {
    tidyComponent(project, component, adj);
  }

  const movedIds = movedSince(project, before);
  clearStaleExpandPushes(project, movedIds);
  refitMovedContainers(project, movedIds);

  return {
    ok: true,
    scope: picked.scope,
    moved: movedIds.size,
    ids: roots.map((n) => n.id)
  };
}

function pickTidyNodes(project, selectedIds) {
  const nodes = project.nodes || [];
  const wanted = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  if (wanted.size) {
    const selected = nodes.filter(
      (n) => wanted.has(n.id) && isDocumentLayerNode(n)
    );
    return {
      nodes: selected,
      scope: 'selection'
    };
  }

  const component = documentComponentFromHead(project);
  if (component.size) {
    const path = nodes.filter(
      (n) => component.has(n.id) && isDocumentLayerNode(n)
    );
    if (path.length) return { nodes: path, scope: 'active-path' };
  }

  const docs = nodes.filter((n) => isDocumentLayerNode(n));
  if (docs.length) return { nodes: docs, scope: 'document' };
  return { nodes: [], scope: 'empty' };
}

function adjacencyAmong(project, roots) {
  const rootSet = new Set(roots.map((n) => n.id));
  const adj = new Map();
  for (const node of roots) adj.set(node.id, []);
  for (const edge of project.edges || []) {
    if (!isDocumentPathEdge(edge)) continue;
    if (!rootSet.has(edge.source) || !rootSet.has(edge.target)) continue;
    adj.get(edge.source).push({ id: edge.target, edge });
    adj.get(edge.target).push({ id: edge.source, edge });
  }
  return adj;
}

function connectedComponents(roots, adj) {
  const seen = new Set();
  const components = [];
  for (const root of roots) {
    if (seen.has(root.id)) continue;
    const ids = [];
    const queue = [root.id];
    seen.add(root.id);
    while (queue.length) {
      const id = queue.shift();
      ids.push(id);
      for (const { id: nid } of adj.get(id) || []) {
        if (seen.has(nid)) continue;
        seen.add(nid);
        queue.push(nid);
      }
    }
    components.push(ids);
  }
  return components;
}

function tidyComponent(project, ids, adj) {
  const nodeMap = new Map((project.nodes || []).map((n) => [n.id, n]));
  const nodes = ids.map((id) => nodeMap.get(id)).filter(Boolean);
  if (!nodes.length) return;

  nodes.sort(compareTopLeft);
  const anchor = nodes[0];
  snapNode(project, anchor);

  const placed = new Set([anchor.id]);
  const queue = [anchor.id];
  while (queue.length) {
    const pid = queue.shift();
    const placedNode = nodeMap.get(pid);
    const neighbors = (adj.get(pid) || []).slice().sort((a, b) => {
      const na = nodeMap.get(a.id);
      const nb = nodeMap.get(b.id);
      if (!na || !nb) return a.id.localeCompare(b.id);
      return compareTopLeft(na, nb);
    });
    for (const { id: nid, edge } of neighbors) {
      if (placed.has(nid)) continue;
      const node = nodeMap.get(nid);
      if (!node) continue;
      const next = placeBeside(project, placedNode, node, edge);
      translateSubtree(
        project,
        nid,
        next.x - node.position.x,
        next.y - node.position.y
      );
      placed.add(nid);
      queue.push(nid);
    }
  }
}

function compareTopLeft(a, b) {
  // Closest to the cluster's top-left corner so nodes shift up and left,
  // not toward a node that is only slightly higher but far to the right.
  const sa = (a.position?.x || 0) + (a.position?.y || 0);
  const sb = (b.position?.x || 0) + (b.position?.y || 0);
  if (sa !== sb) return sa - sb;
  const dy = (a.position?.y || 0) - (b.position?.y || 0);
  if (dy) return dy;
  return (a.position?.x || 0) - (b.position?.x || 0);
}

function snapNode(project, node) {
  const x = snapToGrid(node.position.x);
  const y = snapToGrid(node.position.y);
  translateSubtree(project, node.id, x - node.position.x, y - node.position.y);
}

function placeBeside(project, placed, node, edge) {
  const placedH = getNodeVisualHeight(placed, isHeadNode(project, placed));
  const nodeH = getNodeVisualHeight(node, isHeadNode(project, node));
  const placedW = Number(placed.width) || DEFAULT_NODE_W;
  const nodeW = Number(node.width) || DEFAULT_NODE_W;

  if (isFlowPathEdge(edge)) {
    const y = snapToGrid(placed.position.y);
    if ((node.position.x || 0) >= (placed.position.x || 0)) {
      return {
        x: snapToGrid(placed.position.x + placedW + GAP),
        y
      };
    }
    return {
      x: snapToGrid(placed.position.x - nodeW - GAP),
      y
    };
  }

  const x = snapToGrid(placed.position.x);
  if ((node.position.y || 0) >= (placed.position.y || 0)) {
    return {
      x,
      y: snapToGrid(placed.position.y + placedH + GAP)
    };
  }
  return {
    x,
    y: snapToGrid(placed.position.y - nodeH - GAP)
  };
}

function snapshotPositions(project) {
  const map = new Map();
  for (const node of project.nodes || []) {
    map.set(node.id, {
      x: node.position?.x || 0,
      y: node.position?.y || 0
    });
  }
  return map;
}

function movedSince(project, before) {
  const moved = new Set();
  for (const node of project.nodes || []) {
    const prev = before.get(node.id);
    if (!prev) continue;
    if (node.position.x !== prev.x || node.position.y !== prev.y) {
      moved.add(node.id);
    }
  }
  return moved;
}

function documentComponentFromHead(project) {
  const rootId = project.activeHeadId;
  if (!rootId) return new Set();
  const nodeMap = new Map((project.nodes || []).map((n) => [n.id, n]));
  if (!isDocumentLayerNode(nodeMap.get(rootId))) return new Set();

  const undirected = new Map();
  function link(a, b) {
    let list = undirected.get(a);
    if (!list) {
      list = [];
      undirected.set(a, list);
    }
    list.push(b);
  }
  for (const edge of project.edges || []) {
    if (!isDocumentPathEdge(edge)) continue;
    if (!isDocumentLayerNode(nodeMap.get(edge.source))) continue;
    if (!isDocumentLayerNode(nodeMap.get(edge.target))) continue;
    link(edge.source, edge.target);
    link(edge.target, edge.source);
  }

  const found = new Set([rootId]);
  const queue = [rootId];
  while (queue.length) {
    const id = queue.shift();
    for (const nid of undirected.get(id) || []) {
      if (found.has(nid)) continue;
      found.add(nid);
      queue.push(nid);
    }
    const node = nodeMap.get(id);
    if (node && node.isContainer && Array.isArray(node.children)) {
      for (const cid of node.children) {
        if (found.has(cid)) continue;
        if (!isDocumentLayerNode(nodeMap.get(cid))) continue;
        found.add(cid);
        queue.push(cid);
      }
    }
  }
  return found;
}

function refitMovedContainers(project, movedIds) {
  if (!movedIds.size) return;
  const seen = new Set();
  for (const id of movedIds) {
    const node = (project.nodes || []).find((n) => n.id === id);
    if (!node) continue;
    const fitId = node.parentId || (node.isContainer ? node.id : null);
    if (!fitId || seen.has(fitId)) continue;
    seen.add(fitId);
    fitContainerAndAncestors(project, fitId);
  }
}

function clearStaleExpandPushes(project, movedIds) {
  if (!movedIds.size) return;
  for (const node of project.nodes || []) {
    if (!Array.isArray(node.expandPushes) || node.expandPushes.length === 0) {
      continue;
    }
    if (movedIds.has(node.id)) {
      node.expandPushes = null;
      continue;
    }
    const kept = node.expandPushes.filter((p) => p && !movedIds.has(p.id));
    node.expandPushes = kept.length ? kept : null;
  }
}
