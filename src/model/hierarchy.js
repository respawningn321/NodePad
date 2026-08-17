/**
 * Hierarchy — parent/child graph ops (attach/detach, edge rewire, wrap, deletion).
 *
 * Dual links: node.parentId + parent.children[] (Architecture Spec).
 * Edge policy: parent owns external I/O — when parenting, edges that cross the
 * new parent boundary are rewired to the parent.
 *
 * Container layout geometry (fit, well metrics, hit-tests, translate) lives in
 * containerGeometry.js — import that module for chrome constants and fit.
 *
 * @see CONTEXT.md — Container, Nest, Unparent, Head
 */

import { nextId } from './node.js';
import {
  disconnectFromFamily,
  connectChildToChainTail
} from './edge.js';
import { isDocumentPathEdge, LAYER_DOCUMENT } from './layers.js';
import {
  CONTAINER_PAD,
  CONTAINER_CONTENT_MIN_H,
  CONTAINER_MIN_W,
  CONTAINER_MIN_H,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H,
  getContentBandHeight,
  ensureChildInWell,
  fitContainerToChildren,
  fitContainerAndAncestors,
  snapToGrid
} from './containerGeometry.js';

/** Ensure hierarchy fields exist on a node (in-place). */
export function ensureHierarchyFields(node) {
  if (!node) return node;
  if (node.isContainer == null) node.isContainer = false;
  if (node.parentId === undefined) node.parentId = null;
  if (!Array.isArray(node.children)) node.children = [];
  if (node.applyIndentation == null) node.applyIndentation = true;
  // Ticket 4.8: auto-fit by default; true only after user resize-handle drag
  if (node.manualSize == null) node.manualSize = false;
  return node;
}

/** Normalize hierarchy fields for every node in a project. */
export function normalizeProjectHierarchy(project) {
  if (!project || !Array.isArray(project.nodes)) return project;
  const byId = new Map();
  for (const n of project.nodes) {
    ensureHierarchyFields(n);
    byId.set(n.id, n);
  }

  // Drop dangling parent/child refs; rebuild children from parentId for consistency
  for (const n of project.nodes) {
    if (n.parentId && !byId.has(n.parentId)) n.parentId = null;
    n.children = [];
  }
  for (const n of project.nodes) {
    if (n.parentId && byId.has(n.parentId)) {
      const parent = byId.get(n.parentId);
      parent.isContainer = true;
      if (!parent.children.includes(n.id)) parent.children.push(n.id);
    }
  }
  return project;
}

export function getNode(project, nodeId) {
  return project.nodes.find(n => n.id === nodeId) || null;
}

/** Direct children ids (copy). */
export function getChildIds(project, nodeId) {
  const node = getNode(project, nodeId);
  if (!node || !Array.isArray(node.children)) return [];
  return node.children.slice();
}

/** All descendant ids (depth-first). */
export function getDescendantIds(project, nodeId) {
  const result = [];
  const stack = getChildIds(project, nodeId).slice().reverse();
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    const kids = getChildIds(project, id);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return result;
}

/** Walk parentId chain; true if ancestorId is an ancestor of nodeId. */
export function isAncestor(project, ancestorId, nodeId) {
  if (!ancestorId || !nodeId || ancestorId === nodeId) return false;
  let cur = getNode(project, nodeId);
  const guard = new Set();
  while (cur && cur.parentId) {
    if (guard.has(cur.id)) break;
    guard.add(cur.id);
    if (cur.parentId === ancestorId) return true;
    cur = getNode(project, cur.parentId);
  }
  return false;
}

/** Would making childId a child of parentId create a hierarchy cycle? */
export function wouldCreateHierarchyCycle(project, childId, parentId) {
  if (!childId || !parentId) return false;
  if (childId === parentId) return true;
  return isAncestor(project, childId, parentId) || childId === parentId;
}

/**
 * True if the node is hidden because some ancestor container is collapsed.
 */
export function isHiddenByCollapse(project, nodeId) {
  let cur = getNode(project, nodeId);
  if (!cur) return true;
  const guard = new Set();
  while (cur && cur.parentId) {
    if (guard.has(cur.id)) break;
    guard.add(cur.id);
    const parent = getNode(project, cur.parentId);
    if (!parent) break;
    if (parent.collapsed) return true;
    cur = parent;
  }
  return false;
}

/**
 * Mark or unmark a node as a container.
 * Unmarking reparents children to this node's parent (or root).
 */
export function setContainerFlag(project, nodeId, isContainer = true) {
  const node = getNode(project, nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);

  if (isContainer) {
    node.isContainer = true;
    if (node.applyIndentation == null) node.applyIndentation = true;
    if (!Array.isArray(node.children)) node.children = [];
    return true;
  }

  // Unset: lift children to grandparent
  const childIds = node.children.slice();
  const grandparentId = node.parentId || null;
  for (const cid of childIds) {
    detachFromParent(project, cid);
    if (grandparentId) {
      attachChild(project, grandparentId, cid, { rewireEdges: false, fit: false });
    }
  }
  node.isContainer = false;
  node.children = [];
  return true;
}

/** Detach node from its current parent (if any). Does not delete the node. */
export function detachFromParent(project, nodeId) {
  const node = getNode(project, nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);
  if (!node.parentId) {
    node.parentId = null;
    return true;
  }
  const parent = getNode(project, node.parentId);
  if (parent) {
    ensureHierarchyFields(parent);
    parent.children = parent.children.filter(id => id !== nodeId);
  }
  node.parentId = null;
  return true;
}

/**
 * Attach child under parent. Makes parent a container.
 * @param {{ rewireEdges?: boolean, fit?: boolean, connectChain?: boolean }} [opts]
 *   connectChain=false skips auto chain-append when the caller already wired edges
 *   (e.g. ticket 4.14 create-and-connect into a nested origin).
 */
export function attachChild(project, parentId, childId, opts = {}) {
  const rewireEdges = opts.rewireEdges !== false;
  const fit = opts.fit !== false;
  const connectChain = opts.connectChain !== false;

  if (wouldCreateHierarchyCycle(project, childId, parentId)) return false;
  const parent = getNode(project, parentId);
  const child = getNode(project, childId);
  if (!parent || !child) return false;
  if (parentId === childId) return false;

  ensureHierarchyFields(parent);
  ensureHierarchyFields(child);

  // Already attached
  if (child.parentId === parentId && parent.children.includes(childId)) {
    if (fit) fitContainerToChildren(project, parentId);
    return true;
  }

  detachFromParent(project, childId);

  parent.isContainer = true;
  if (parent.applyIndentation == null) parent.applyIndentation = true;
  child.parentId = parentId;
  if (!parent.children.includes(childId)) parent.children.push(childId);

  if (rewireEdges) rewireExternalEdgesToParent(project, parentId, [childId]);
  if (connectChain) connectChildToChainTail(project, parentId, childId);
  if (fit) {
    ensureChildInWell(project, parentId, childId);
    fitContainerToChildren(project, parentId);
  }
  return true;
}

/**
 * Drag-onto reparent: target becomes parent (and container); dragged becomes child.
 */
export function reparentOnto(project, childId, parentId) {
  return attachChild(project, parentId, childId, { rewireEdges: true, fit: true });
}

/**
 * Detach a child from its container parent (keeps the node; clears parentId).
 * Disconnects edges to the old container family and bridges the remaining chain
 * so siblings rejoin (A→B→C unparent B ⇒ A→C).
 * Refits the old parent. Returns previous parent id or null.
 */
export function removeFromContainer(project, nodeId) {
  const node = getNode(project, nodeId);
  if (!node || !node.parentId) return null;
  const parentId = node.parentId;

  const family = [parentId, ...getDescendantIds(project, parentId)];
  const leaving = [nodeId, ...getDescendantIds(project, nodeId)];
  disconnectFromFamily(project, leaving, family);

  detachFromParent(project, nodeId);
  fitContainerAndAncestors(project, parentId);
  return parentId;
}

/**
 * When nodes become children of parent, rewire edges that leave the parent
 * subtree so the parent owns external I/O.
 *
 * For each edge with one endpoint in `newMemberIds` (or full descendant set
 * of parent after attach) and the other outside the parent subtree:
 * - replace the inside endpoint with parentId
 * - drop the edge if the rewrite is invalid (self-loop, duplicate, Head target,
 *   would give parent two in/out)
 */
export function rewireExternalEdgesToParent(project, parentId, memberIds) {
  const parent = getNode(project, parentId);
  if (!parent) return;

  const descendants = new Set(getDescendantIds(project, parentId));
  for (const id of memberIds || []) descendants.add(id);

  const inside = new Set([parentId, ...descendants]);

  // Attach/link edges are not document path topology — leave them on their nodes.
  const kept = project.edges.filter(e => !isDocumentPathEdge(e));
  const pathEdges = project.edges.filter(isDocumentPathEdge);

  const next = [];
  for (const edge of pathEdges) {
    const srcIn = inside.has(edge.source);
    const tgtIn = inside.has(edge.target);

    // Fully internal among descendants (sibling chains) — keep as-is
    // Fully external — keep as-is
    // Parent↔child edges are kept for now and converted to sibling links below
    if (srcIn === tgtIn) {
      next.push(edge);
      continue;
    }

    // Cross boundary: parent owns external I/O — rewire inside end → parent
    // when the parent still has a free in/out slot (counting edges already
    // queued AND existing edges that remain fully external). Otherwise keep
    // the edge on the child so sibling chains / head→parent are not clobbered.
    let source = edge.source;
    let target = edge.target;
    if (srcIn && !tgtIn) {
      const parentHasOut =
        next.some(e => e.source === parentId) ||
        pathEdges.some(
          e =>
            e !== edge &&
            e.source === parentId &&
            !inside.has(e.target)
        );
      if (!parentHasOut) source = parentId;
    }
    if (!srcIn && tgtIn) {
      const parentHasIn =
        next.some(e => e.target === parentId) ||
        pathEdges.some(
          e =>
            e !== edge &&
            e.target === parentId &&
            !inside.has(e.source)
        );
      if (!parentHasIn) target = parentId;
    }

    if (source === target) continue;

    const targetNode = getNode(project, target);
    if (targetNode && targetNode.isHead) continue;

    if (next.some(e => e.source === source && e.target === target)) continue;

    next.push({ ...edge, source, target });
  }

  // Parent↔descendant edges are not hierarchy links — convert them back into
  // sibling chains when possible so sequential nest of A→B does not destroy A→B.
  const filtered = [];
  for (const e of next) {
    const touchesParent = e.source === parentId || e.target === parentId;
    if (!touchesParent) {
      filtered.push(e);
      continue;
    }
    const other = e.source === parentId ? e.target : e.source;
    if (!descendants.has(other)) {
      filtered.push(e);
      continue;
    }
    const converted = convertParentChildEdgeToSibling(
      filtered,
      parentId,
      e,
      descendants
    );
    if (converted) filtered.push(converted);
  }

  // Enforce max one outgoing / one incoming (linear chain rule)
  const outOf = new Map();
  const inOf = new Map();
  const cleaned = [];
  for (const e of filtered) {
    if (outOf.has(e.source) || inOf.has(e.target)) continue;
    outOf.set(e.source, e.id);
    inOf.set(e.target, e.id);
    cleaned.push(e);
  }
  project.edges = kept.concat(cleaned);
}

/**
 * When a rewired edge is parent↔child, re-home it onto a free sibling so
 * chains nested one-at-a-time keep sibling connections for Document View.
 */
function convertParentChildEdgeToSibling(existingEdges, parentId, edge, descendants) {
  const hasOut = id => existingEdges.some(e => e.source === id);
  const hasIn = id => existingEdges.some(e => e.target === id);

  if (edge.source === parentId && descendants.has(edge.target)) {
    for (const sid of descendants) {
      if (sid === edge.target) continue;
      if (hasOut(sid)) continue;
      if (hasIn(edge.target)) continue;
      return { ...edge, source: sid, target: edge.target };
    }
    return null;
  }

  if (edge.target === parentId && descendants.has(edge.source)) {
    if (hasOut(edge.source)) return null;
    for (const tid of descendants) {
      if (tid === edge.source) continue;
      if (hasIn(tid)) continue;
      return { ...edge, source: edge.source, target: tid };
    }
    return null;
  }

  return null;
}

/**
 * Wrap selected nodes in a new container.
 *
 * Group (not a Head) only nests: existing document path edges stay on the
 * selected nodes. To File (asHead) still takes external I/O onto the new Head
 * and can chain unconnected children.
 *
 * @param {{ asHead?: boolean, title?: string, rewireEdges?: boolean, connectChain?: boolean }} [opts]
 * @returns {object|null} the new container node
 */
export function wrapNodesInContainer(project, ids, opts = {}) {
  const asHead = !!opts.asHead;
  const title = opts.title != null ? opts.title : asHead ? '' : 'Group';
  const rewireExternal = asHead
    ? opts.rewireEdges !== false
    : opts.rewireEdges === true;
  const connectChain = asHead
    ? opts.connectChain !== false
    : opts.connectChain === true;

  const list = [];
  const seen = new Set();
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    const n = getNode(project, id);
    if (!n) continue;
    seen.add(id);
    list.push(n);
  }
  if (list.length === 0) return null;

  const selectedSet = new Set(list.map(n => n.id));
  const topLevel = list.filter(n => {
    let cur = n;
    const guard = new Set();
    while (cur && cur.parentId) {
      if (guard.has(cur.id)) break;
      guard.add(cur.id);
      if (selectedSet.has(cur.parentId)) return false;
      cur = getNode(project, cur.parentId);
    }
    return true;
  });
  if (topLevel.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of topLevel) {
    const w = n.width || DEFAULT_NODE_W;
    const h = n.height || DEFAULT_NODE_H;
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + w);
    maxY = Math.max(maxY, n.position.y + h);
  }

  const pad = CONTAINER_PAD;
  // Reserve content band above the selection so Group/To File has a clear
  // content section and children sit in the well below.
  const contentBand = getContentBandHeight(
    { contentBandHeight: CONTAINER_CONTENT_MIN_H },
    asHead
  );
  const cx = snapToGrid(minX - pad);
  const cy = snapToGrid(minY - contentBand);
  const cw = Math.max(CONTAINER_MIN_W, maxX - minX + pad * 2);
  const ch = Math.max(CONTAINER_MIN_H, maxY - minY + contentBand + pad);

  const parentIds = new Set(topLevel.map(n => n.parentId || null));
  const sharedParent =
    parentIds.size === 1 ? [...parentIds][0] : null;

  const container = {
    id: nextId(),
    title,
    content: '',
    position: { x: cx, y: cy },
    width: cw,
    height: ch,
    collapsed: false,
    isHead: asHead,
    documentType: 'plain',
    isContainer: true,
    parentId: null,
    children: [],
    applyIndentation: true,
    manualSize: false,
    contentBandHeight: CONTAINER_CONTENT_MIN_H,
    expandPushes: null,
    settings: {},
    layer: LAYER_DOCUMENT
  };
  project.nodes.push(container);

  if (asHead) {
    project.activeHeadId = container.id;
    if (!Array.isArray(project.openTabIds)) project.openTabIds = [];
    if (!project.openTabIds.includes(container.id)) {
      project.openTabIds.push(container.id);
    }
  }

  if (sharedParent) {
    attachChild(project, sharedParent, container.id, {
      rewireEdges: false,
      fit: false
    });
  }

  for (const n of topLevel) {
    attachChild(project, container.id, n.id, {
      rewireEdges: false,
      fit: false,
      connectChain
    });
  }

  if (rewireExternal) {
    rewireExternalEdgesToParent(
      project,
      container.id,
      topLevel.map(n => n.id)
    );
  }

  fitContainerToChildren(project, container.id);
  if (sharedParent) fitContainerAndAncestors(project, sharedParent);

  return container;
}

/**
 * Clean hierarchy when deleting a node: lift children to grandparent, detach from parent.
 * Call before removing the node from project.nodes.
 */
export function prepareNodeDeletion(project, nodeId) {
  const node = getNode(project, nodeId);
  if (!node) return;
  ensureHierarchyFields(node);

  const grandparentId = node.parentId || null;
  const childIds = (node.children || []).slice();

  for (const cid of childIds) {
    detachFromParent(project, cid);
    if (grandparentId) {
      attachChild(project, grandparentId, cid, { rewireEdges: false, fit: false });
    }
  }

  detachFromParent(project, nodeId);
  if (grandparentId) fitContainerAndAncestors(project, grandparentId);
}

/**
 * Depth of a node in the container hierarchy (root = 0).
 * Only counts ancestors with applyIndentation (used by plain assembly indent).
 */
export function getHierarchyDepth(project, nodeId) {
  let depth = 0;
  let cur = getNode(project, nodeId);
  const guard = new Set();
  while (cur && cur.parentId) {
    if (guard.has(cur.id)) break;
    guard.add(cur.id);
    const parent = getNode(project, cur.parentId);
    if (!parent) break;
    if (parent.isContainer && parent.applyIndentation !== false) {
      depth += 1;
    }
    cur = parent;
  }
  return depth;
}

/**
 * Ordered child ids for assembly fallbacks (spatial Y then X).
 * Prefer assembler.topologicalSort when sibling edges exist.
 */
export function getOrderedChildIds(project, containerId) {
  const ids = getChildIds(project, containerId);
  return ids
    .map(id => getNode(project, id))
    .filter(Boolean)
    .sort((a, b) => {
      if (a.position.y !== b.position.y) return a.position.y - b.position.y;
      return a.position.x - b.position.x;
    })
    .map(n => n.id);
}
