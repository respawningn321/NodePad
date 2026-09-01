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

import {
  nextId,
  isFileContainer,
  isPlanContainer,
  isGroupContainer,
  isHeadNode,
  enclosingFileId
} from './node.js';
import {
  disconnectFromFamily,
  connectChildToChainTail,
  promotePlanEdgesToContainer
} from './edge.js';
import {
  isDocumentPathEdge,
  isContextLayerNode,
  LAYER_DOCUMENT,
  LAYER_CONTEXT
} from './layers.js';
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
  snapToGrid,
  translateSubtree
} from './containerGeometry.js';

export { isFileContainer, isPlanContainer, isGroupContainer, enclosingFileId };

let lastPlanEdgePromote = { attachMoved: 0, linkMoved: 0, linkDropped: 0 };

export function getLastPlanEdgePromote() {
  return lastPlanEdgePromote;
}

export function planEdgesWerePromoted(stats = lastPlanEdgePromote) {
  return !!(
    stats &&
    (stats.attachMoved || stats.linkMoved || stats.linkDropped)
  );
}

function emptyPromoteStats() {
  return { attachMoved: 0, linkMoved: 0, linkDropped: 0 };
}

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

  // A File stays a File — emptying or Unset must not demote it.
  if (isFileContainer(node)) return false;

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
 * Why Nest would fail, or null if allowed.
 * Plan Nodes nest only into a Plan container; Plan containers do not Nest.
 * A loose Plan is not a Nest host — dropping a document onto it must not
 * promote it into a Plan container with a document child. Refuse copy names
 * the host a Plan Node or a Plan container, matching which it is.
 */
export function getNestError(project, parentId, childId) {
  if (!parentId || !childId) return 'Invalid drop target';
  if (parentId === childId) return 'Invalid drop target';
  if (wouldCreateHierarchyCycle(project, childId, parentId)) {
    return 'Cannot nest a node into its own descendant';
  }
  const parent = getNode(project, parentId);
  const child = getNode(project, childId);
  if (!parent || !child) return 'Node not found';

  if (isPlanContainer(child)) {
    return 'Cannot nest Plan containers';
  }
  if (isContextLayerNode(child)) {
    if (!isPlanContainer(parent)) {
      return 'Plans can only nest into a Plan container';
    }
    return null;
  }
  if (isPlanContainer(parent)) {
    return 'Plan containers hold Plan Nodes only';
  }
  if (isContextLayerNode(parent)) {
    return 'Cannot nest into a Plan Node';
  }
  // Group / File cannot hold a Head or File.
  if (isHeadNode(project, child)) {
    return 'Cannot nest a Head into this container';
  }
  return null;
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
  lastPlanEdgePromote = emptyPromoteStats();

  if (getNestError(project, parentId, childId)) return false;
  const parent = getNode(project, parentId);
  const child = getNode(project, childId);
  if (!parent || !child) return false;

  ensureHierarchyFields(parent);
  ensureHierarchyFields(child);

  const skipDocPath =
    !!(parent.isHead || isFileContainer(parent)) || isPlanContainer(parent);
  const doRewire = skipDocPath ? false : rewireEdges;
  const doChain = skipDocPath ? false : connectChain;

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

  if (doRewire) rewireExternalEdgesToParent(project, parentId, [childId]);
  if (doChain) connectChildToChainTail(project, parentId, childId);
  if (parent.isHead) parent.isContainer = true;
  if (isPlanContainer(parent) && isContextLayerNode(child)) {
    lastPlanEdgePromote = promotePlanEdgesToContainer(
      project,
      parentId,
      childId
    );
  }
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
 * Drop every document-path edge that touches a File or crosses its boundary.
 * Sibling path among descendants is kept.
 */
export function sealFilePath(project, fileId) {
  const file = getNode(project, fileId);
  if (!file || !file.isHead) return;
  file.isContainer = true;
  const descendants = new Set(getDescendantIds(project, fileId));
  project.edges = (project.edges || []).filter(e => {
    if (!isDocumentPathEdge(e)) return true;
    if (e.source === fileId || e.target === fileId) return false;
    const srcIn = descendants.has(e.source);
    const tgtIn = descendants.has(e.target);
    if (srcIn !== tgtIn) return false;
    return true;
  });
}

function topLevelNodes(project, nodes) {
  const selectedSet = new Set(nodes.map(n => n.id));
  return nodes.filter(n => {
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
}

function documentMembers(project, ids) {
  const list = [];
  const seen = new Set();
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    const n = getNode(project, id);
    if (!n || isContextLayerNode(n)) continue;
    seen.add(id);
    list.push(n);
  }
  return list;
}

function planNodeMembers(project, ids) {
  const list = [];
  const seen = new Set();
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    const n = getNode(project, id);
    if (!n || !isContextLayerNode(n)) continue;
    if (isPlanContainer(n)) return null;
    seen.add(id);
    list.push(n);
  }
  return list;
}

function rectsOverlap(a, b) {
  const aw = a.width || DEFAULT_NODE_W;
  const ah = a.height || DEFAULT_NODE_H;
  const bw = b.width || DEFAULT_NODE_W;
  const bh = b.height || DEFAULT_NODE_H;
  return (
    a.position.x < b.position.x + bw &&
    a.position.x + aw > b.position.x &&
    a.position.y < b.position.y + bh &&
    a.position.y + ah > b.position.y
  );
}

/** Shift a container (and children) so it does not overlap listed nodes. */
export function placeContainerClearOf(project, containerId, avoidIds) {
  const container = getNode(project, containerId);
  if (!container) return;
  const descendants = new Set(getDescendantIds(project, containerId));
  const avoid = new Set((avoidIds || []).filter(id => id && id !== containerId));
  if (avoid.size === 0) return;
  const GAP = 40;
  for (let i = 0; i < 16; i++) {
    let hit = null;
    for (const id of avoid) {
      const n = getNode(project, id);
      if (!n || descendants.has(n.id)) continue;
      if (rectsOverlap(container, n)) {
        hit = n;
        break;
      }
    }
    if (!hit) return;
    const dx =
      hit.position.x + (hit.width || DEFAULT_NODE_W) + GAP - container.position.x;
    translateSubtree(project, containerId, Math.max(GAP, dx), 0);
  }
}

/** Push free peers that overlap a grown File downward. */
export function pushOverlappingPeers(project, fileId) {
  const file = getNode(project, fileId);
  if (!file) return;
  const descendants = new Set(getDescendantIds(project, fileId));
  const GAP = 24;
  for (const n of project.nodes) {
    if (n.id === fileId || descendants.has(n.id)) continue;
    if (n.parentId) continue;
    if (!rectsOverlap(file, n)) continue;
    const dy = file.position.y + (file.height || DEFAULT_NODE_H) + GAP - n.position.y;
    if (dy > 0) translateSubtree(project, n.id, 0, dy);
  }
}

/**
 * Existing Head becomes a File; regular members Nest into it.
 * Drops Head↔child path; keeps sibling path wholly inside the File.
 */
export function promoteHeadToFile(project, headId, memberIds) {
  const head = getNode(project, headId);
  if (!head || !isHeadNode(project, head)) return null;
  head.isContainer = true;
  if (head.applyIndentation == null) head.applyIndentation = true;

  const members = documentMembers(project, memberIds).filter(
    n => n.id !== headId && !isHeadNode(project, n)
  );
  const topLevel = topLevelNodes(project, members);
  for (const n of topLevel) {
    attachChild(project, head.id, n.id, {
      rewireEdges: false,
      connectChain: false,
      fit: false
    });
  }
  sealFilePath(project, head.id);
  for (const n of topLevel) {
    ensureChildInWell(project, head.id, n.id);
  }
  fitContainerToChildren(project, head.id);
  if (head.parentId) fitContainerAndAncestors(project, head.parentId);
  pushOverlappingPeers(project, head.id);
  return head;
}

/**
 * Wrap selected nodes in a new container.
 *
 * Group (not a Head) only nests: existing document path edges stay on the
 * selected nodes. To File (asHead) mints a sealed File — no path in or out.
 * asPlanContainer wraps loose Plan Nodes as a Context-layer Plan container.
 *
 * @param {{ asHead?: boolean, asPlanContainer?: boolean, title?: string, rewireEdges?: boolean, connectChain?: boolean }} [opts]
 * @returns {object|null} the new container node
 */
export function wrapNodesInContainer(project, ids, opts = {}) {
  const asPlanContainer = !!opts.asPlanContainer;
  const asHead = asPlanContainer ? false : !!opts.asHead;
  const title =
    opts.title != null ? opts.title : asHead || asPlanContainer ? '' : 'Group';
  const rewireExternal = asHead || asPlanContainer ? false : opts.rewireEdges === true;
  const connectChain = asHead || asPlanContainer ? false : opts.connectChain === true;

  const list = asPlanContainer
    ? planNodeMembers(project, ids)
    : documentMembers(project, ids);
  if (!list || list.length === 0) return null;
  if (!asPlanContainer && list.some(n => isHeadNode(project, n))) return null;

  const topLevel = topLevelNodes(project, list);
  if (topLevel.length === 0) return null;

  const sourceFiles = new Set();
  if (!asPlanContainer) {
    for (const n of topLevel) {
      const fid = enclosingFileId(project, n.id);
      if (fid) sourceFiles.add(fid);
    }
  }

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
    layer: asPlanContainer ? LAYER_CONTEXT : LAYER_DOCUMENT
  };
  project.nodes.push(container);

  if (asHead) {
    project.activeHeadId = container.id;
    if (!Array.isArray(project.openTabIds)) project.openTabIds = [];
    if (!project.openTabIds.includes(container.id)) {
      project.openTabIds.push(container.id);
    }
  }

  // New Plan containers stay on the canvas.
  if (
    !asPlanContainer &&
    sharedParent &&
    !(asHead && isFileContainer(getNode(project, sharedParent)))
  ) {
    attachChild(project, sharedParent, container.id, {
      rewireEdges: false,
      fit: false
    });
  }

  const promote = emptyPromoteStats();
  for (const n of topLevel) {
    attachChild(project, container.id, n.id, {
      rewireEdges: false,
      fit: false,
      connectChain
    });
    const p = lastPlanEdgePromote;
    promote.attachMoved += p.attachMoved;
    promote.linkMoved += p.linkMoved;
    promote.linkDropped += p.linkDropped;
  }
  lastPlanEdgePromote = promote;

  if (rewireExternal) {
    rewireExternalEdgesToParent(
      project,
      container.id,
      topLevel.map(n => n.id)
    );
  }

  fitContainerToChildren(project, container.id);
  if (container.parentId) fitContainerAndAncestors(project, container.parentId);
  if (asHead) {
    sealFilePath(project, container.id);
    placeContainerClearOf(project, container.id, [...sourceFiles]);
    pushOverlappingPeers(project, container.id);
  }
  for (const fid of sourceFiles) {
    if (fid !== container.id) fitContainerAndAncestors(project, fid);
  }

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
