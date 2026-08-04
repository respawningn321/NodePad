/**
 * Hierarchy — parent/child containers, bounds fitting, wrap helpers
 *
 * Dual links: node.parentId + parent.children[] (Architecture Spec).
 * Edge policy (ticket 2.3): parent owns external I/O — when parenting,
 * edges that cross the new parent boundary are rewired to the parent.
 */

import { nextId } from './node.js';
import {
  disconnectFromFamily,
  connectChildToChainTail
} from './edge.js';

// Local snap avoids circular import with project.js (which loads hierarchy on load).
const GRID = 20;
function snapToGrid(value) {
  return Math.round(value / GRID) * GRID;
}

/** Padding around children inside the children well */
export const CONTAINER_PAD = 16;
/** Header strip height (matches CSS) */
export const CONTAINER_HEADER_H = 28;
/** Extra title row under header for Head containers */
export const CONTAINER_HEAD_TITLE_H = 24;
/** Inline document-type + structure settings strip on Head nodes (3.6) */
export const CONTAINER_HEAD_STRUCTURE_H = 92;
/** Own content band (title/body of the container) — kept clear of children */
export const CONTAINER_CONTENT_MIN_H = 72;
export const CONTAINER_CONTENT_MAX_H = 120;
/** Gap / separator between content band and children well */
export const CONTAINER_WELL_GAP = 10;
/**
 * Reserved strip at the top of the children well for the "children" label.
 * Child nodes are not allowed to overlap this strip.
 */
export const CONTAINER_WELL_LABEL_H = 22;
/** Minimum empty well height so the frame still looks like a group */
export const CONTAINER_WELL_MIN_H = 100;
/** Minimum container size when empty / newly marked */
export const CONTAINER_MIN_W = 300;
export const CONTAINER_MIN_H = 200;

/** Default free-node size (also used by Reset size) */
export const DEFAULT_NODE_W = 320;
export const DEFAULT_NODE_H = 160;

/**
 * Height of the non-child chrome: header (+ head title) + content band + gap.
 * Children must sit strictly below this so they never cover container content.
 */
export function getContentBandHeight(container, isHead = false) {
  const stored = Number(container?.contentBandHeight);
  const contentH = Number.isFinite(stored) && stored > 0
    ? Math.min(CONTAINER_CONTENT_MAX_H, Math.max(CONTAINER_CONTENT_MIN_H, stored))
    : CONTAINER_CONTENT_MIN_H;
  // Head: title row + inline document type / structure settings (3.6)
  const headExtra = isHead
    ? CONTAINER_HEAD_TITLE_H + CONTAINER_HEAD_STRUCTURE_H
    : 0;
  return CONTAINER_HEADER_H + headExtra + contentH + CONTAINER_WELL_GAP;
}

/** Canvas Y where the children well begins (below container content). */
export function getChildrenWellTop(container, isHead = false) {
  return (container?.position?.y || 0) + getContentBandHeight(container, isHead);
}

/**
 * Canvas Y where child *nodes* may start (below the reserved label strip).
 */
export function getChildrenContentTop(container, isHead = false) {
  return getChildrenWellTop(container, isHead) + CONTAINER_WELL_LABEL_H;
}

/**
 * True if a canvas point is outside a node's rectangle.
 */
export function isPointOutsideNode(node, canvasX, canvasY, pad = 0) {
  if (!node) return true;
  const w = node.width || DEFAULT_NODE_W;
  const h = node.collapsed
    ? node.height || 36
    : node.height || DEFAULT_NODE_H;
  return (
    canvasX < node.position.x - pad ||
    canvasY < node.position.y - pad ||
    canvasX > node.position.x + w + pad ||
    canvasY > node.position.y + h + pad
  );
}

/**
 * True if the child should unparent after a Shift-drag:
 * child center outside parent, or drop pointer outside parent.
 */
export function isOutsideParentBounds(project, childId, pad = 4, dropPoint = null) {
  const child = getNode(project, childId);
  if (!child || !child.parentId) return true;
  const parent = getNode(project, child.parentId);
  if (!parent) return true;

  // Drop pointer outside parent frame
  if (
    dropPoint &&
    isPointOutsideNode(parent, dropPoint.x, dropPoint.y, pad)
  ) {
    return true;
  }

  return isChildCenterOutsideParent(child, parent, pad);
}

/** Child geometric center outside parent rectangle (no drop-pointer check). */
function isChildCenterOutsideParent(child, parent, pad = 4) {
  if (!child || !parent) return true;
  const pw = parent.width || CONTAINER_MIN_W;
  const ph = parent.collapsed
    ? parent.height || 36
    : parent.height || CONTAINER_MIN_H;
  const cx = child.position.x + (child.width || DEFAULT_NODE_W) / 2;
  const cy = child.position.y + (child.height || DEFAULT_NODE_H) / 2;
  return (
    cx < parent.position.x - pad ||
    cy < parent.position.y - pad ||
    cx > parent.position.x + pw + pad ||
    cy > parent.position.y + ph + pad
  );
}

/**
 * Multi-select Shift-unparent decision for one parent group.
 * True if the drop pointer is outside the parent, or **any** listed child's
 * center is outside — so a partial overlap does not strand half the selection.
 * Only children whose parentId matches `parentId` are considered.
 */
export function shouldUnparentFromParent(
  project,
  parentId,
  childIds,
  pad = 4,
  dropPoint = null
) {
  const parent = getNode(project, parentId);
  if (!parent) return true;

  if (
    dropPoint &&
    isPointOutsideNode(parent, dropPoint.x, dropPoint.y, pad)
  ) {
    return true;
  }

  for (const id of childIds || []) {
    const child = getNode(project, id);
    if (!child || child.parentId !== parentId) continue;
    if (isChildCenterOutsideParent(child, parent, pad)) return true;
  }
  return false;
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

  // Family before detach (parent + all current descendants including this node)
  const family = [parentId, ...getDescendantIds(project, parentId)];
  const leaving = [nodeId, ...getDescendantIds(project, nodeId)];
  disconnectFromFamily(project, leaving, family);

  detachFromParent(project, nodeId);
  fitContainerAndAncestors(project, parentId);
  return parentId;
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
  // parentId is under childId → cycle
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
  // When false, skip auto chain-append (caller already wired edges, e.g. 4.14 create)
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
  // Append to the bottom of the sibling chain when the new child is free
  if (connectChain) connectChildToChainTail(project, parentId, childId);
  if (fit) {
    // Place new child into the children well if it still overlaps content
    ensureChildInWell(project, parentId, childId);
    fitContainerToChildren(project, parentId);
  }
  return true;
}

/**
 * If a child overlaps the parent's content band (or sits above/left of the
 * well), shift that child's subtree into the well without moving the parent.
 */
export function ensureChildInWell(project, parentId, childId) {
  const parent = getNode(project, parentId);
  const child = getNode(project, childId);
  if (!parent || !child) return;

  const isHead = !!parent.isHead;
  // Sit below the reserved "children" label strip, not just the content band
  const wellTop = getChildrenContentTop(parent, isHead);
  const wellLeft = parent.position.x + CONTAINER_PAD;

  let dx = 0;
  let dy = 0;
  if (child.position.y < wellTop) dy = wellTop - child.position.y;
  if (child.position.x < wellLeft) dx = wellLeft - child.position.x;
  if (dx || dy) translateSubtree(project, childId, dx, dy);
}

/**
 * Drag-onto reparent: target becomes parent (and container); dragged becomes child.
 */
export function reparentOnto(project, childId, parentId) {
  return attachChild(project, parentId, childId, { rewireEdges: true, fit: true });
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

  const next = [];
  for (const edge of project.edges) {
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
        project.edges.some(
          e =>
            e !== edge &&
            e.source === parentId &&
            !inside.has(e.target) // external out already
        );
      if (!parentHasOut) source = parentId;
    }
    if (!srcIn && tgtIn) {
      const parentHasIn =
        next.some(e => e.target === parentId) ||
        project.edges.some(
          e =>
            e !== edge &&
            e.target === parentId &&
            !inside.has(e.source) // external in already (e.g. head→parent)
        );
      if (!parentHasIn) target = parentId;
    }

    // Self-loop after rewire → drop
    if (source === target) continue;

    // Head cannot be a connection target
    const targetNode = getNode(project, target);
    if (targetNode && targetNode.isHead) continue;

    // Drop if this source→target already queued
    if (next.some(e => e.source === source && e.target === target)) continue;

    next.push({ id: edge.id, source, target });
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
      filtered.push(e); // real external edge on the parent
      continue;
    }
    // Try parent→child ⇒ sibling→child, or child→parent ⇒ child→sibling
    const converted = convertParentChildEdgeToSibling(
      filtered,
      parentId,
      e,
      descendants
    );
    if (converted) filtered.push(converted);
    // else drop (no free sibling slot)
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
  project.edges = cleaned;
}

/**
 * When a rewired edge is parent↔child, re-home it onto a free sibling so
 * chains nested one-at-a-time keep sibling connections for Document View.
 */
function convertParentChildEdgeToSibling(existingEdges, parentId, edge, descendants) {
  const hasOut = id => existingEdges.some(e => e.source === id);
  const hasIn = id => existingEdges.some(e => e.target === id);

  if (edge.source === parentId && descendants.has(edge.target)) {
    // parent → child  ⇒  free sibling → child
    for (const sid of descendants) {
      if (sid === edge.target) continue;
      if (hasOut(sid)) continue;
      if (hasIn(edge.target) && edge.target !== edge.target) continue;
      // target may already have in among existing — skip if so
      if (hasIn(edge.target)) continue;
      return { id: edge.id, source: sid, target: edge.target };
    }
    return null;
  }

  if (edge.target === parentId && descendants.has(edge.source)) {
    // child → parent  ⇒  child → free sibling
    if (hasOut(edge.source)) return null;
    for (const tid of descendants) {
      if (tid === edge.source) continue;
      if (hasIn(tid)) continue;
      return { id: edge.id, source: edge.source, target: tid };
    }
    return null;
  }

  return null;
}

/**
 * Size container around children (top-left fixed).
 *
 * Ticket 4.8 policy:
 * - **Auto** (`manualSize` false, default): tight fit — grow *and* shrink to
 *   children (empty → minimum frame).
 * - **Manual** (`manualSize` true, set by resize handle): grow-only — never
 *   shrink below the user-chosen size; still expand if children would overflow.
 * - **Reset size** clears `manualSize` and re-enables full auto-fit.
 */
export function fitContainerToChildren(project, containerId) {
  const container = getNode(project, containerId);
  if (!container || !container.isContainer) return;
  ensureHierarchyFields(container);
  if (container.collapsed) return;

  const isHead = !!container.isHead;
  const contentBand = getContentBandHeight(container, isHead);
  const minFrameH = contentBand + CONTAINER_WELL_LABEL_H + CONTAINER_WELL_MIN_H;
  const childrenTop = getChildrenContentTop(container, isHead);
  const wellLeft = container.position.x + CONTAINER_PAD;
  const manual = !!container.manualSize;

  const childIds = container.children.filter(id => getNode(project, id));

  if (childIds.length === 0) {
    if (manual) {
      // Keep user frame; only enforce absolute minimums
      container.width = Math.max(container.width || CONTAINER_MIN_W, CONTAINER_MIN_W);
      container.height = Math.max(container.height || CONTAINER_MIN_H, minFrameH);
    } else {
      // Full auto: collapse empty container to minimum chrome
      container.width = CONTAINER_MIN_W;
      container.height = minFrameH;
    }
    return;
  }

  // Keep children below the label strip and inside left padding (as a group)
  let minX = Infinity;
  let minY = Infinity;
  for (const cid of childIds) {
    const child = getNode(project, cid);
    if (!child) continue;
    minX = Math.min(minX, child.position.x);
    minY = Math.min(minY, child.position.y);
  }

  let groupDx = 0;
  let groupDy = 0;
  if (Number.isFinite(minY) && minY < childrenTop) groupDy = childrenTop - minY;
  if (Number.isFinite(minX) && minX < wellLeft) groupDx = wellLeft - minX;

  if (groupDx || groupDy) {
    for (const cid of childIds) {
      translateSubtree(project, cid, groupDx, groupDy);
    }
  }

  // Tight bounds from children only (top-left fixed — never move container.position)
  let maxR = container.position.x + CONTAINER_MIN_W;
  let maxB = container.position.y + minFrameH;

  for (const cid of childIds) {
    const child = getNode(project, cid);
    if (!child) continue;
    const w = child.width || DEFAULT_NODE_W;
    const h = child.height || DEFAULT_NODE_H;
    maxR = Math.max(maxR, child.position.x + w + CONTAINER_PAD);
    maxB = Math.max(maxB, child.position.y + h + CONTAINER_PAD);
  }

  const neededW = Math.max(CONTAINER_MIN_W, maxR - container.position.x);
  const neededH = Math.max(minFrameH, maxB - container.position.y);

  if (manual) {
    // Grow-only: respect user size as floor, expand if children overflow
    container.width = Math.max(container.width || CONTAINER_MIN_W, neededW);
    container.height = Math.max(container.height || CONTAINER_MIN_H, neededH);
  } else {
    // Full auto: hug children (shrink or grow)
    container.width = neededW;
    container.height = neededH;
  }
}

/** Fit this container then walk up ancestors. */
export function fitContainerAndAncestors(project, nodeId) {
  let cur = getNode(project, nodeId);
  const guard = new Set();
  while (cur) {
    if (guard.has(cur.id)) break;
    guard.add(cur.id);
    if (cur.isContainer) fitContainerToChildren(project, cur.id);
    cur = cur.parentId ? getNode(project, cur.parentId) : null;
  }
}

/**
 * Move a node and all descendants by the same delta (absolute positions).
 */
export function translateSubtree(project, rootId, dx, dy) {
  if (!dx && !dy) return;
  const root = getNode(project, rootId);
  if (!root) return;
  root.position.x += dx;
  root.position.y += dy;
  for (const id of getDescendantIds(project, rootId)) {
    const n = getNode(project, id);
    if (n) {
      n.position.x += dx;
      n.position.y += dy;
    }
  }
}

/**
 * Expand drag ids so moving a container also moves its descendants.
 * Avoids double-counting when both parent and child are already selected.
 */
export function expandDragIds(project, ids) {
  const set = new Set();
  for (const id of ids || []) {
    if (!id || set.has(id)) continue;
    set.add(id);
    for (const d of getDescendantIds(project, id)) set.add(d);
  }
  return [...set];
}

/**
 * Hit-test: find a node under (canvasX, canvasY) excluding excludeIds.
 * Prefers the topmost (last in project.nodes) non-hidden node whose bounds contain the point.
 * When preferring a drop parent, skip descendants of the dragged node.
 */
export function findNodeAtPoint(project, canvasX, canvasY, excludeIds = []) {
  const exclude = new Set(excludeIds);
  // Walk reverse so later-rendered (visually on top) wins; also prefer smaller area
  const hits = [];
  for (const node of project.nodes) {
    if (exclude.has(node.id)) continue;
    if (isHiddenByCollapse(project, node.id)) continue;
    const w = node.width || 320;
    const h = node.collapsed
      ? node.height || 36
      : node.height || 160;
    if (
      canvasX >= node.position.x &&
      canvasX <= node.position.x + w &&
      canvasY >= node.position.y &&
      canvasY <= node.position.y + h
    ) {
      hits.push({ node, area: w * h });
    }
  }
  if (hits.length === 0) return null;
  // Prefer smallest area (most specific nested target)
  hits.sort((a, b) => a.area - b.area);
  return hits[0].node;
}

/**
 * Wrap selected nodes in a new container.
 * @param {{ asHead?: boolean, title?: string }} [opts]
 * @returns {object|null} the new container node
 */
export function wrapNodesInContainer(project, ids, opts = {}) {
  const asHead = !!opts.asHead;
  const title = opts.title != null ? opts.title : asHead ? '' : 'Group';

  const list = [];
  const seen = new Set();
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    const n = getNode(project, id);
    if (!n) continue;
    // Skip nodes whose ancestor is also in the selection (wrap top-level only)
    seen.add(id);
    list.push(n);
  }
  if (list.length === 0) return null;

  const selectedSet = new Set(list.map(n => n.id));
  const topLevel = list.filter(n => {
    // Exclude if any ancestor is also selected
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

  // Bounding box of top-level selection
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of topLevel) {
    const w = n.width || 320;
    const h = n.height || 160;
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

  // Shared grandparent if all top-level share one; else root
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
    settings: {}
  };
  project.nodes.push(container);

  if (asHead) {
    project.activeHeadId = container.id;
    if (!Array.isArray(project.openTabIds)) project.openTabIds = [];
    if (!project.openTabIds.includes(container.id)) {
      project.openTabIds.push(container.id);
    }
  }

  // Attach under shared parent if any
  if (sharedParent) {
    attachChild(project, sharedParent, container.id, {
      rewireEdges: false,
      fit: false
    });
  }

  // Reparent top-level selection into container
  for (const n of topLevel) {
    attachChild(project, container.id, n.id, {
      rewireEdges: false,
      fit: false
    });
  }

  // Rewire external edges once for the whole group
  rewireExternalEdgesToParent(
    project,
    container.id,
    topLevel.map(n => n.id)
  );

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
    // Only count parents that apply indentation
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

