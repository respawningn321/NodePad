/**
 * Container layout geometry — well metrics, fit-to-children, hit-tests, translate.
 *
 * Owns chrome constants that must match the canvas container well (see index.html).
 * Hierarchy graph ops (attach/detach, edge rewire, wrap topology) live in hierarchy.js.
 *
 * @see CONTEXT.md — Container, Nest, Unparent
 */

import {
  getNode,
  getDescendantIds,
  isHiddenByCollapse
} from './hierarchy.js';

/** Canvas snap grid (shared with project-level placement). */
export const GRID = 20;

export function snapToGrid(value) {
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
 * Clamp a measured content-band height into the allowed chrome range.
 * Single source for view writeback and layout math.
 */
export function clampContentBandHeight(h) {
  const n = Number(h);
  if (!Number.isFinite(n) || n <= 0) return CONTAINER_CONTENT_MIN_H;
  return Math.min(CONTAINER_CONTENT_MAX_H, Math.max(CONTAINER_CONTENT_MIN_H, n));
}

/** Minimum height of the children well (label strip + empty well floor). */
export function getChildrenWellMinHeight() {
  return CONTAINER_WELL_MIN_H + CONTAINER_WELL_LABEL_H;
}

/**
 * Height of the non-child chrome: header (+ head title) + content band + gap.
 * Children must sit strictly below this so they never cover container content.
 */
export function getContentBandHeight(container, isHead = false) {
  const contentH = clampContentBandHeight(container?.contentBandHeight);
  // Head: title row + inline document type / structure settings (3.6)
  const headExtra = isHead
    ? CONTAINER_HEAD_TITLE_H + CONTAINER_HEAD_STRUCTURE_H
    : 0;
  return CONTAINER_HEADER_H + headExtra + contentH + CONTAINER_WELL_GAP;
}

/** Minimum full container frame: chrome + well floor. */
export function getMinContainerFrameHeight(container, isHead = false) {
  return getContentBandHeight(container, isHead) + getChildrenWellMinHeight();
}

/**
 * Pixel height of the children well for a fitted/frame height.
 * Used by node view so well min-height cannot drift from layout math.
 */
export function getWellHeightForFrame(container, isHead = false) {
  const bandH = getContentBandHeight(container, isHead);
  const frameH = container?.height || CONTAINER_MIN_H;
  return Math.max(getChildrenWellMinHeight(), frameH - bandH);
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
 * If a child overlaps the parent's content band (or sits above/left of the
 * well), shift that child's subtree into the well without moving the parent.
 */
export function ensureChildInWell(project, parentId, childId) {
  const parent = getNode(project, parentId);
  const child = getNode(project, childId);
  if (!parent || !child) return;

  const isHead = !!parent.isHead;
  const wellTop = getChildrenContentTop(parent, isHead);
  const wellLeft = parent.position.x + CONTAINER_PAD;

  let dx = 0;
  let dy = 0;
  if (child.position.y < wellTop) dy = wellTop - child.position.y;
  if (child.position.x < wellLeft) dx = wellLeft - child.position.x;
  if (dx || dy) translateSubtree(project, childId, dx, dy);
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
  if (container.collapsed) return;

  const isHead = !!container.isHead;
  const minFrameH = getMinContainerFrameHeight(container, isHead);
  const childrenTop = getChildrenContentTop(container, isHead);
  const wellLeft = container.position.x + CONTAINER_PAD;
  const manual = !!container.manualSize;

  const childIds = (container.children || []).filter(id => getNode(project, id));

  if (childIds.length === 0) {
    if (manual) {
      container.width = Math.max(container.width || CONTAINER_MIN_W, CONTAINER_MIN_W);
      container.height = Math.max(container.height || CONTAINER_MIN_H, minFrameH);
    } else {
      container.width = CONTAINER_MIN_W;
      container.height = minFrameH;
    }
    return;
  }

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
    container.width = Math.max(container.width || CONTAINER_MIN_W, neededW);
    container.height = Math.max(container.height || CONTAINER_MIN_H, neededH);
  } else {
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
 * Prefers the smallest-area hit among non-hidden nodes (nested target).
 */
export function findNodeAtPoint(project, canvasX, canvasY, excludeIds = []) {
  const exclude = new Set(excludeIds);
  const hits = [];
  for (const node of project.nodes) {
    if (exclude.has(node.id)) continue;
    if (isHiddenByCollapse(project, node.id)) continue;
    const w = node.width || DEFAULT_NODE_W;
    const h = node.collapsed
      ? node.height || 36
      : node.height || DEFAULT_NODE_H;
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
  hits.sort((a, b) => a.area - b.area);
  return hits[0].node;
}
