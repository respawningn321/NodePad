/**
 * Single source of truth + simple store
 */

import {
  createProject,
  loadProject,
  snapToGrid,
  autosaveProject,
  loadAutosave,
  clearAutosave
} from './model/project.js';
import {
  createNode,
  createHeadNode,
  moveNode,
  toggleCollapse,
  deleteNode,
  duplicateNode,
  setNodeHeight,
  syncIdCounterFromProject,
  isHeadNode
} from './model/node.js';
import {
  createEdge,
  deleteEdge,
  getConnectError,
  insertNodeOnEdge,
  disconnectBoundaryEdges,
  connectChildToChainTail,
  syncEdgeIdCounterFromProject
} from './model/edge.js';
import {
  assemble,
  getReachableNodes,
  resolveHeadAssemblySettings,
  ensureHeadSettings,
  normalizeDocumentType,
  DEFAULT_INDENT_SIZE
} from './model/assembler.js';
import {
  normalizeTitleType,
  normalizeContentType,
  normalizeContainerType
} from './model/translators/markdown.js';
import {
  pushNodesForExpand,
  reverseExpandPushes,
  measureNodeHeightFromDom
} from './model/layout.js';
import {
  setContainerFlag,
  reparentOnto,
  attachChild,
  ensureChildInWell,
  wouldCreateHierarchyCycle,
  fitContainerAndAncestors,
  expandDragIds,
  wrapNodesInContainer,
  ensureHierarchyFields,
  getDescendantIds,
  isHiddenByCollapse,
  removeFromContainer,
  isOutsideParentBounds,
  shouldUnparentFromParent,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H,
  CONTAINER_MIN_W,
  CONTAINER_MIN_H,
  getContentBandHeight,
  CONTAINER_WELL_LABEL_H,
  CONTAINER_WELL_MIN_H
} from './model/hierarchy.js';

const MAX_UNDO = 50;

let project = createProject();
/** Ordered selection (selection order matters for chain-connect). */
let selectedIds = [];
/** Node currently in content-edit mode (double-click). Null = select-only. */
let editingNodeId = null;
/** Preferred focus target when entering edit: 'title' | 'body' | null */
let editingField = null;
let undoStack = [];
let autosaveTimer = null;

function clearEditIfOutsideSelection() {
  if (editingNodeId && !selectedIds.includes(editingNodeId)) {
    editingNodeId = null;
    editingField = null;
  }
}

function scheduleAutosave() {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    autosaveProject(project);
  }, 200);
}

/** Flush autosave immediately (before unload / after big actions) */
export function flushAutosave() {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  autosaveProject(project);
}

function pushUndo() {
  undoStack.push(JSON.stringify(project));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

/** Get current project state */
export function getState() {
  return project;
}

/** Replace project state (for load / new) */
export function setState(p) {
  project = p;
  selectedIds = [];
  undoStack = [];
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
}

/**
 * Primary selected node id (last in selection order), or null.
 * Kept for single-node APIs / context focus.
 */
export function getSelected() {
  return selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
}

/** Full ordered selection (copy) */
export function getSelectedIds() {
  return selectedIds.slice();
}

/**
 * Select a node (does not enter edit mode).
 * @param {string|null} nodeId
 * @param {{ additive?: boolean }} [opts] additive=true → Ctrl+click toggle
 */
export function selectNode(nodeId, opts = {}) {
  if (!nodeId) {
    selectedIds = [];
    clearEditIfOutsideSelection();
    return;
  }

  if (opts.additive) {
    const idx = selectedIds.indexOf(nodeId);
    if (idx >= 0) {
      selectedIds = selectedIds.filter(id => id !== nodeId);
    } else {
      selectedIds = [...selectedIds, nodeId];
    }
  } else {
    selectedIds = [nodeId];
  }

  clearEditIfOutsideSelection();
}

/** Replace selection with the given ordered ids (e.g. marquee) */
export function setSelection(ids) {
  const seen = new Set();
  selectedIds = [];
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    if (!project.nodes.some(n => n.id === id)) continue;
    seen.add(id);
    selectedIds.push(id);
  }
  clearEditIfOutsideSelection();
}

/** Deselect */
export function deselectAll() {
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
}

/** Enter inline edit mode for a node (double-click). field: 'title' | 'body' */
export function startEditing(nodeId, field = 'body') {
  if (!selectedIds.includes(nodeId)) selectedIds = [nodeId];
  else {
    // Move edited node to end (primary)
    selectedIds = [...selectedIds.filter(id => id !== nodeId), nodeId];
  }
  editingNodeId = nodeId;
  editingField = field === 'title' ? 'title' : 'body';
}

/** Leave edit mode */
export function stopEditing() {
  editingNodeId = null;
  editingField = null;
}

/** Currently editing node id, or null */
export function getEditing() {
  return editingNodeId;
}

/** Preferred field to focus when rendering edit mode */
export function getEditingField() {
  return editingField;
}

/** Create a new node at canvas position (already snapped) */
export function addNode(x, y, title = '', content = '') {
  pushUndo();
  const node = createNode(project, snapToGrid(x), snapToGrid(y), title, content);
  selectedIds = [node.id];
  editingNodeId = null;
  scheduleAutosave();
  return node;
}

/** Move a node (no undo — used during drag; snap/commit separately) */
export function doMoveNode(nodeId, x, y) {
  moveNode(project, nodeId, x, y);
}

/** Commit drag with snap + undo snapshot taken at drag start via beginGesture */
export function commitMoveNode(nodeId, x, y) {
  moveNode(project, nodeId, snapToGrid(x), snapToGrid(y));
  fitContainerAndAncestors(project, nodeId);
  scheduleAutosave();
}

/** Move several nodes by the same delta (group drag frame) */
export function doMoveNodes(positions) {
  for (const { id, x, y } of positions) {
    moveNode(project, id, x, y);
  }
}

/**
 * Commit group drag with snap.
 * @param {{ skipFit?: boolean }} [opts] skipFit=true when Shift-unparenting so
 *   fitContainer does not pull the child back inside before detach.
 */
export function commitMoveNodes(positions, opts = {}) {
  for (const { id, x, y } of positions) {
    moveNode(project, id, snapToGrid(x), snapToGrid(y));
  }
  if (!opts.skipFit) {
    const fitted = new Set();
    for (const { id } of positions) {
      const node = project.nodes.find(n => n.id === id);
      const parentId = node?.parentId;
      if (parentId && !fitted.has(parentId)) {
        fitted.add(parentId);
        fitContainerAndAncestors(project, parentId);
      }
      // Container itself may need refit after children moved with it
      if (node?.isContainer && !fitted.has(id)) {
        fitted.add(id);
        fitContainerAndAncestors(project, id);
      }
    }
  }
  scheduleAutosave();
}

/** Snap-only positions then refit listed container ids (post-unparent cleanup). */
export function refitContainers(containerIds) {
  const seen = new Set();
  for (const id of containerIds || []) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    fitContainerAndAncestors(project, id);
  }
  scheduleAutosave();
}

/**
 * Expand selection to include descendants so dragging a container moves children.
 */
export function getExpandedDragIds(ids) {
  return expandDragIds(project, ids && ids.length ? ids : selectedIds);
}

/**
 * Mark / unmark a node as a container (right-click “Set as container”).
 */
export function doSetAsContainer(nodeId, isContainer = true) {
  if (!nodeId) return false;
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);
  if (!!node.isContainer === !!isContainer) return true;
  pushUndo();
  setContainerFlag(project, nodeId, isContainer);
  scheduleAutosave();
  return true;
}

/**
 * Drag-onto parenting: make target the parent container of the dragged node.
 * @returns {{ ok: boolean, reason?: string }}
 */
export function doReparentOnto(childId, parentId) {
  if (!childId || !parentId || childId === parentId) {
    return { ok: false, reason: 'Invalid drop target' };
  }
  const child = project.nodes.find(n => n.id === childId);
  const parent = project.nodes.find(n => n.id === parentId);
  if (!child || !parent) return { ok: false, reason: 'Node not found' };

  // Cannot drop onto own descendant
  const descendants = new Set(getDescendantIds(project, childId));
  if (descendants.has(parentId)) {
    return { ok: false, reason: 'Cannot parent a node into its own descendant' };
  }

  // Already a child of this parent
  if (child.parentId === parentId) return { ok: true };

  // Undo already pushed at drag start (gesture) — only push if not already
  // gesturing; callers that used beginGesture should pass withUndo:false
  pushUndo();
  const ok = reparentOnto(project, childId, parentId);
  if (!ok) {
    undoStack.pop();
    return { ok: false, reason: 'Could not reparent' };
  }
  scheduleAutosave();
  return { ok: true };
}

/**
 * Drag-onto without an extra undo frame (undo was captured at drag start).
 */
export function doReparentOntoInGesture(childId, parentId) {
  if (!childId || !parentId || childId === parentId) {
    return { ok: false, reason: 'Invalid drop target' };
  }
  const child = project.nodes.find(n => n.id === childId);
  const parent = project.nodes.find(n => n.id === parentId);
  if (!child || !parent) return { ok: false, reason: 'Node not found' };

  const descendants = new Set(getDescendantIds(project, childId));
  if (descendants.has(parentId)) {
    return { ok: false, reason: 'Cannot parent a node into its own descendant' };
  }
  if (child.parentId === parentId) {
    // Already nested — still try to append to chain if free
    connectChildToChainTail(project, parentId, childId);
    scheduleAutosave();
    return { ok: true };
  }

  const ok = reparentOnto(project, childId, parentId);
  if (!ok) return { ok: false, reason: 'Could not reparent' };
  // reparentOnto → attachChild already calls connectChildToChainTail
  scheduleAutosave();
  return { ok: true };
}

/**
 * Multi-select drag-onto without an extra undo frame (ticket 4.13).
 * Nests every intentional id under parentId, all-or-nothing.
 * Expanded drag descendants that were not selected are not nested.
 * Fit runs once after the batch so children are not snapped mid-nest.
 *
 * @param {string|string[]} childIds intentional selection ids
 * @param {string} parentId drop target
 * @returns {{ ok: boolean, count?: number, reason?: string }}
 */
export function doReparentManyOntoInGesture(childIds, parentId) {
  const raw = (
    Array.isArray(childIds) ? childIds : childIds ? [childIds] : []
  ).filter(Boolean);
  const seen = new Set();
  const list = [];
  for (const id of raw) {
    if (seen.has(id)) continue;
    seen.add(id);
    list.push(id);
  }

  if (!parentId || list.length === 0) {
    return { ok: false, reason: 'Invalid drop target' };
  }
  const parent = project.nodes.find(n => n.id === parentId);
  if (!parent) return { ok: false, reason: 'Node not found' };

  // Never nest the target into itself
  const toNest = list.filter(id => id !== parentId);
  if (toNest.length === 0) {
    return { ok: false, reason: 'Invalid drop target' };
  }

  // Validate all first — refuse entire batch on any illegal hierarchy
  for (const childId of toNest) {
    const child = project.nodes.find(n => n.id === childId);
    if (!child) return { ok: false, reason: 'Node not found' };
    if (wouldCreateHierarchyCycle(project, childId, parentId)) {
      return {
        ok: false,
        reason: 'Cannot parent a node into its own descendant'
      };
    }
  }

  // Single intentional → reuse the single-node path (fit + chain identical)
  if (toNest.length === 1) {
    const one = doReparentOntoInGesture(toNest[0], parentId);
    return one.ok ? { ok: true, count: 1 } : one;
  }

  let count = 0;
  for (const childId of toNest) {
    const child = project.nodes.find(n => n.id === childId);
    if (!child) continue;
    if (child.parentId === parentId) {
      connectChildToChainTail(project, parentId, childId);
      count += 1;
      continue;
    }
    // Defer fit until after the full batch
    const ok = attachChild(project, parentId, childId, {
      rewireEdges: true,
      fit: false,
      connectChain: true
    });
    if (!ok) {
      // Should not happen after pre-validation; avoid reporting success
      return { ok: false, reason: 'Could not reparent' };
    }
    count += 1;
  }

  // Place each new child into the well, then one container refit
  for (const childId of toNest) {
    ensureChildInWell(project, parentId, childId);
  }
  fitContainerAndAncestors(project, parentId);
  scheduleAutosave();
  return { ok: true, count };
}

/**
 * Remove node(s) from their parent container (right-click or modifier-drag out).
 * @param {string|string[]} [ids]
 * @returns {number} count removed
 */
export function doRemoveFromContainer(ids) {
  const list = resolveSelectionIds(
    Array.isArray(ids) ? ids : ids ? [ids] : null
  );
  const toRemove = list.filter(id => {
    const n = project.nodes.find(x => x.id === id);
    return n && n.parentId;
  });
  if (toRemove.length === 0) return 0;
  pushUndo();
  for (const id of toRemove) {
    removeFromContainer(project, id);
  }
  scheduleAutosave();
  return toRemove.length;
}

/**
 * During a Shift-drag gesture: unparent nested node(s) that were dragged
 * outside their parent bounds. Accepts one id or many (multi-select).
 *
 * Only ids in the list that currently have a parentId are considered — expanded
 * drag descendants that were not selected are not unparented.
 * Per parent group: if the drop pointer or any selected child is outside,
 * every listed nested child of that parent is unparented (no half-stranded set).
 *
 * No extra undo frame (gesture already captured).
 * @param {string|string[]} childIds
 * @param {{ x: number, y: number }|null} [dropPoint] canvas coords of mouseup
 * @returns {{ ok: boolean, count: number, parentIds: string[], parentId?: string, reason?: string }}
 */
export function doUnparentIfOutsideInGesture(childIds, dropPoint = null) {
  const ids = (
    Array.isArray(childIds) ? childIds : childIds ? [childIds] : []
  ).filter(Boolean);

  // Intentional nested roots only
  const nested = [];
  for (const id of ids) {
    const n = project.nodes.find(x => x.id === id);
    if (n && n.parentId) nested.push(id);
  }
  if (nested.length === 0) {
    return { ok: false, reason: 'Not nested', count: 0, parentIds: [] };
  }

  // Group by current parent
  const byParent = new Map();
  for (const id of nested) {
    const n = project.nodes.find(x => x.id === id);
    if (!n?.parentId) continue;
    const pid = n.parentId;
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(id);
  }

  const parentIds = [];
  let count = 0;
  for (const [parentId, group] of byParent) {
    // Single-child path keeps prior isOutsideParentBounds semantics;
    // multi uses group rule (any outside / drop outside → all).
    const should =
      group.length === 1
        ? isOutsideParentBounds(project, group[0], 4, dropPoint)
        : shouldUnparentFromParent(project, parentId, group, 4, dropPoint);
    if (!should) continue;

    for (const id of group) {
      const prev = removeFromContainer(project, id);
      if (prev) {
        count += 1;
        if (!parentIds.includes(prev)) parentIds.push(prev);
      }
    }
  }

  if (count === 0) {
    return {
      ok: false,
      reason: 'Still inside container',
      count: 0,
      parentIds: []
    };
  }

  scheduleAutosave();
  return {
    ok: true,
    count,
    parentIds,
    // Back-compat for single-node callers that read parentId
    parentId: parentIds[0] || null
  };
}

/**
 * Live-resize a node (no undo per frame; beginGesture at resize start).
 * Containers: marks `manualSize` so auto-fit becomes grow-only (ticket 4.8).
 */
export function doResizeNode(nodeId, width, height) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);
  const minW = node.isContainer ? CONTAINER_MIN_W : 160;
  const minH = node.isContainer
    ? getContentBandHeight(node, !!node.isHead) +
      CONTAINER_WELL_LABEL_H +
      CONTAINER_WELL_MIN_H
    : 80;
  node.width = Math.max(minW, Math.round(width));
  if (!node.collapsed) {
    node.height = Math.max(minH, Math.round(height));
  }
  if (node.isContainer) {
    // User used the resize handle — lock out auto-shrink until Reset size
    node.manualSize = true;
    // Grow-only fit if children overflow the new frame
    fitContainerAndAncestors(project, nodeId);
  } else if (node.parentId) {
    fitContainerAndAncestors(project, node.parentId);
  }
  return true;
}

/** Commit resize after gesture */
export function commitResizeNode(nodeId, width, height) {
  doResizeNode(nodeId, width, height);
  scheduleAutosave();
}

/**
 * Reset node/container to default size (right-click).
 * Containers: clear manualSize and full auto-fit to children (ticket 4.8).
 * Free nodes get 320×160.
 */
export function doResetNodeSize(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return false;
  pushUndo();
  ensureHierarchyFields(node);
  if (node.isContainer) {
    node.manualSize = false;
    node.width = CONTAINER_MIN_W;
    if (!node.collapsed) {
      node.height = CONTAINER_MIN_H;
      fitContainerAndAncestors(project, nodeId);
    }
  } else {
    node.width = DEFAULT_NODE_W;
    if (!node.collapsed) node.height = DEFAULT_NODE_H;
    if (node.parentId) fitContainerAndAncestors(project, node.parentId);
  }
  scheduleAutosave();
  return true;
}

/** Per-container Apply indentation toggle (default on). */
export function doSetApplyIndentation(nodeId, apply) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);
  if (!node.isContainer) return false;
  const next = apply !== false;
  if (node.applyIndentation === next) return true;
  pushUndo();
  node.applyIndentation = next;
  scheduleAutosave();
  return true;
}

export function doToggleApplyIndentation(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);
  if (!node.isContainer) return false;
  pushUndo();
  node.applyIndentation = node.applyIndentation === false;
  scheduleAutosave();
  return true;
}

/**
 * Multi-select → Group: wrap selection in a normal container.
 * Accepts selection of ≥ 1 node.
 * @returns {object|null} new container node
 */
export function doGroupSelection(ids) {
  const list = resolveSelectionIds(ids);
  if (list.length === 0) return null;
  pushUndo();
  const container = wrapNodesInContainer(project, list, {
    asHead: false,
    title: 'Group'
  });
  if (!container) {
    undoStack.pop();
    return null;
  }
  selectedIds = [container.id];
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return container;
}

/**
 * Multi-select → To File: wrap selection in a new Head container, activate it.
 * @returns {object|null} new Head-container node
 */
export function doSelectionToFile(ids) {
  const list = resolveSelectionIds(ids);
  if (list.length === 0) return null;
  pushUndo();
  const container = wrapNodesInContainer(project, list, {
    asHead: true,
    title: ''
  });
  if (!container) {
    undoStack.pop();
    return null;
  }
  selectedIds = [container.id];
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return container;
}

/** Whether a node should be interactive/visible on the canvas. */
export function isNodeCanvasVisible(nodeId) {
  return !isHiddenByCollapse(project, nodeId);
}

/** Snapshot state before a multi-step gesture (e.g. drag start) */
export function beginGesture() {
  pushUndo();
}

/**
 * Toggle collapse. On expand, caller should render then call finishExpandLayout.
 * On collapse, reverse expand pushes immediately.
 * Containers: children stay in the model but are hidden while collapsed (2.2).
 */
export function doToggleCollapse(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return { expanded: false };

  pushUndo();

  if (node.collapsed) {
    // Expanding — restore child visibility via render; refit container bounds
    node.collapsed = false;
    if (node.isContainer) {
      fitContainerAndAncestors(project, nodeId);
    }
    scheduleAutosave();
    return { expanded: true, nodeId };
  }

  // Collapsing — restore positions first, then collapse
  reverseExpandPushes(project, node);
  node.collapsed = true;
  // Heads keep a taller collapsed height so the note/title stays visible
  // Head-containers ("File Head") use the same taller collapsed chrome
  node.height = isHeadNode(project, node) ? 58 : 36;
  // Drop hidden descendants from selection (they are not interactive)
  if (node.isContainer) {
    const hidden = new Set(getDescendantIds(project, nodeId));
    selectedIds = selectedIds.filter(id => !hidden.has(id));
    if (editingNodeId && hidden.has(editingNodeId)) {
      editingNodeId = null;
      editingField = null;
    }
  }
  scheduleAutosave();
  return { expanded: false, nodeId };
}

/**
 * After expanding + first paint, measure height and push neighbors.
 * Call after renderAllNodes so DOM height is real.
 */
export function finishExpandLayout(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || node.collapsed) return;

  if (node.isContainer && Array.isArray(node.children) && node.children.length > 0) {
    fitContainerAndAncestors(project, nodeId);
  } else {
    const measured = measureNodeHeightFromDom(nodeId);
    if (measured) node.height = measured;
  }

  // Push only same-parent peers (nested children move with their container)
  pushNodesForExpand(project, nodeId);

  // If we expanded inside a container, grow the parent well after peer shifts
  if (node.parentId) {
    fitContainerAndAncestors(project, node.parentId);
  } else if (node.isContainer) {
    fitContainerAndAncestors(project, nodeId);
  }

  scheduleAutosave();
}

/**
 * Resolve the id list for bulk selection actions.
 * Prefer an explicit list (e.g. captured at context-menu open).
 */
function resolveSelectionIds(ids) {
  if (ids && ids.length) {
    const seen = new Set();
    const list = [];
    for (const id of ids) {
      if (!id || seen.has(id)) continue;
      if (!project.nodes.some(n => n.id === id)) continue;
      seen.add(id);
      list.push(id);
    }
    return list;
  }
  return selectedIds.slice();
}

/**
 * Delete all selected nodes (and their incident edges).
 * @param {string[]} [ids] optional override (menu-captured selection)
 */
export function doDeleteSelected(ids) {
  const list = resolveSelectionIds(ids);
  if (list.length === 0) return false;
  pushUndo();
  for (const id of list) deleteNode(project, id);
  pruneOpenTabs();
  // If active was reassigned to another Head, keep a tab open for it
  if (project.activeHeadId) openTab(project.activeHeadId);
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return true;
}

/** Delete a specific node */
export function doDeleteNode(nodeId) {
  if (!nodeId) return false;
  return doDeleteSelected([nodeId]);
}

/**
 * Duplicate all selected nodes; preserve relative layout; select the copies.
 * Copies are offset +40,+40 from each source (relative geometry kept).
 * Edges are not copied (same as single-node duplicate).
 * @param {string[]} [ids] optional override (menu-captured selection)
 * @returns {object|object[]|null}
 */
export function doDuplicateSelected(ids) {
  const list = resolveSelectionIds(ids);
  if (list.length === 0) return null;
  pushUndo();
  const copies = [];
  for (const id of list) {
    const copy = duplicateNode(project, id);
    if (copy) copies.push(copy);
  }
  if (copies.length === 0) {
    undoStack.pop();
    return null;
  }
  selectedIds = copies.map(c => c.id);
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return copies.length === 1 ? copies[0] : copies;
}

/** Duplicate a specific node */
export function doDuplicateNode(nodeId) {
  if (!nodeId) return null;
  return doDuplicateSelected([nodeId]);
}

/**
 * Remove only edges that leave the selection (one end inside, one outside).
 * Edges entirely inside the selection are kept.
 * Bridges the gap when possible so the outer chain rejoins (A→[sel]→C ⇒ A→C)
 * and nested container children are not left as permanent orphans.
 * @param {string[]} [ids] optional override (menu-captured selection)
 * @returns {boolean}
 */
export function doDisconnectSelection(ids) {
  const list = resolveSelectionIds(ids);
  if (list.length === 0) return false;
  pushUndo();
  const { removed, bridged } = disconnectBoundaryEdges(project, list, {
    bridge: true
  });
  if (removed === 0) {
    undoStack.pop();
    return false;
  }
  scheduleAutosave();
  // Stash last bridge count for toast (optional consumers)
  doDisconnectSelection._lastBridged = bridged;
  return true;
}

function ensureOpenTabIds() {
  if (!Array.isArray(project.openTabIds)) project.openTabIds = [];
}

/** Keep openTabIds limited to existing Head nodes. */
function pruneOpenTabs() {
  ensureOpenTabIds();
  const headIds = new Set(project.nodes.filter(n => n.isHead).map(n => n.id));
  project.openTabIds = project.openTabIds.filter(id => headIds.has(id));
}

/**
 * Add a Head id to the Document View tab list (no-op if already open).
 * Does not change activeHeadId by itself.
 */
export function openTab(headId) {
  if (!headId) return false;
  const node = project.nodes.find(n => n.id === headId);
  if (!node || !node.isHead) return false;
  ensureOpenTabIds();
  if (!project.openTabIds.includes(headId)) {
    project.openTabIds.push(headId);
    scheduleAutosave();
  }
  return true;
}

/**
 * Close a Document View tab. Head stays on the canvas.
 * If the closed tab was active, activate another open tab (or null).
 */
export function closeTab(headId) {
  if (!headId) return false;
  ensureOpenTabIds();
  const idx = project.openTabIds.indexOf(headId);
  if (idx < 0) return false;
  pushUndo();
  project.openTabIds.splice(idx, 1);
  if (project.activeHeadId === headId) {
    const next =
      project.openTabIds[idx] ||
      project.openTabIds[idx - 1] ||
      project.openTabIds[project.openTabIds.length - 1] ||
      null;
    project.activeHeadId = next;
  }
  scheduleAutosave();
  return true;
}

/**
 * Set the active assembly root. Only existing Heads (isHead) may be activated.
 * Does NOT promote content nodes to Head (1.2b: no promote-to-Head).
 * Also opens a Document View tab for that Head (1.3).
 */
export function doSetActiveHead(nodeId) {
  if (!nodeId) return false;
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || !node.isHead) return false;

  ensureOpenTabIds();
  const alreadyActive = project.activeHeadId === nodeId;
  const alreadyOpen = project.openTabIds.includes(nodeId);
  if (alreadyActive && alreadyOpen) return true;

  pushUndo();
  project.activeHeadId = nodeId;
  if (!project.openTabIds.includes(nodeId)) {
    project.openTabIds.push(nodeId);
  }
  scheduleAutosave();
  return true;
}

/**
 * @deprecated Promote-to-Head removed in 1.2b. Use doSetActiveHead / doCreateHead.
 * Kept as alias that only activates existing Heads (never promotes).
 */
export function doSetHead(nodeId) {
  return doSetActiveHead(nodeId);
}

/**
 * Create a new Head (pure config) at canvas position — "New Head / New File".
 * Makes it active and opens a Document View tab by default.
 */
export function doCreateHead(x, y, title = '', makeActive = true) {
  pushUndo();
  const sx = snapToGrid(x);
  const sy = snapToGrid(y);
  const node = createHeadNode(project, sx, sy, title, makeActive);
  ensureOpenTabIds();
  if (!project.openTabIds.includes(node.id)) {
    project.openTabIds.push(node.id);
  }
  if (makeActive || !project.activeHeadId) {
    project.activeHeadId = node.id;
  }
  selectedIds = [node.id];
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return node;
}

/** Alias used by some UI call sites */
export function addHead(x, y, title = '') {
  return doCreateHead(x, y, title, true);
}

/**
 * Try to connect two nodes (source bottom → target top) with undo.
 * @returns {{ ok: boolean, reason?: string }}
 */
export function tryConnect(sourceId, targetId) {
  const reason = getConnectError(project, sourceId, targetId);
  if (reason) return { ok: false, reason };

  pushUndo();
  const success = createEdge(project, sourceId, targetId);
  if (!success) {
    undoStack.pop();
    return { ok: false, reason: 'Could not create connection' };
  }
  scheduleAutosave();
  return { ok: true };
}

/**
 * Create a free node at (x, y) and wire it from a connection-handle drag (ticket 4.14).
 * - handleType 'bottom' → fromNode → new (new is target)
 * - handleType 'top' → new → fromNode (new is source)
 * If `from` is nested in a container, the new node joins the same container and
 * the container (and ancestors) auto-fit to encompass it.
 * Single undo frame. Selects the new node and enters body edit.
 * @returns {{ ok: boolean, reason?: string, node?: object }}
 */
export function doCreateAndConnectFromHandle(fromNodeId, handleType, x, y) {
  const from = project.nodes.find(n => n.id === fromNodeId);
  if (!from) return { ok: false, reason: 'Node not found' };
  if (handleType !== 'bottom' && handleType !== 'top') {
    return { ok: false, reason: 'Invalid handle' };
  }

  // Origin-side capacity before we allocate a node (fail closed, no undo frame)
  if (handleType === 'bottom') {
    if (project.edges.some(e => e.source === fromNodeId)) {
      return { ok: false, reason: 'Source already has an outgoing connection' };
    }
  } else {
    if (isHeadNode(project, from)) {
      return { ok: false, reason: 'Head cannot receive connections' };
    }
    if (project.edges.some(e => e.target === fromNodeId)) {
      return { ok: false, reason: 'Target already has an incoming connection' };
    }
  }

  const sx = snapToGrid(x);
  const sy = snapToGrid(y);

  pushUndo();
  const node = createNode(project, sx, sy, '', '');

  const sourceId = handleType === 'bottom' ? fromNodeId : node.id;
  const targetId = handleType === 'bottom' ? node.id : fromNodeId;

  const reason = getConnectError(project, sourceId, targetId);
  if (reason) {
    project.nodes = project.nodes.filter(n => n.id !== node.id);
    undoStack.pop();
    return { ok: false, reason };
  }

  if (!createEdge(project, sourceId, targetId)) {
    project.nodes = project.nodes.filter(n => n.id !== node.id);
    undoStack.pop();
    return { ok: false, reason: 'Could not create connection' };
  }

  // Nested origin → same container family + auto-expand frame.
  // Edge is already correct (sibling chain); skip rewire + chain-append.
  // fit:false here — ensureChildInWell + fitContainerAndAncestors once after.
  const nestParentId = from.parentId || null;
  if (nestParentId) {
    const attached = attachChild(project, nestParentId, node.id, {
      rewireEdges: false,
      connectChain: false,
      fit: false
    });
    if (attached) {
      ensureChildInWell(project, nestParentId, node.id);
      fitContainerAndAncestors(project, nestParentId);
    }
  }

  selectedIds = [node.id];
  editingNodeId = node.id;
  editingField = 'body';
  scheduleAutosave();
  return { ok: true, node };
}

/**
 * Create the next node below `fromNodeId` and connect current → new (ticket 4.15).
 * Used by Ctrl/Cmd+Enter while editing. Placement is grid-snapped below the origin
 * with clear vertical spacing. Reuses doCreateAndConnectFromHandle for edge rules,
 * container nest + auto-fit, single undo frame, and body edit on the new node.
 * @returns {{ ok: boolean, reason?: string, node?: object }}
 */
export function doCreateNextConnectedNode(fromNodeId) {
  const from = project.nodes.find(n => n.id === fromNodeId);
  if (!from) return { ok: false, reason: 'Node not found' };

  const h = from.height || DEFAULT_NODE_H;
  // Two grid units of breathing room so the new node never lands on the origin
  const gap = 40;
  const x = from.position.x;
  const y = from.position.y + h + gap;

  return doCreateAndConnectFromHandle(fromNodeId, 'bottom', x, y);
}

/**
 * Wire nodes in order: ids[0]→ids[1]→… Invalid links skipped with reasons.
 * @returns {{ created: number, skipped: { from: string, to: string, reason: string }[] }}
 */
export function tryConnectChain(ids) {
  const list = (ids || []).filter(Boolean);
  if (list.length < 2) {
    return { created: 0, skipped: [{ from: null, to: null, reason: 'Need at least two nodes' }] };
  }

  pushUndo();
  let created = 0;
  const skipped = [];

  for (let i = 0; i < list.length - 1; i++) {
    const from = list[i];
    const to = list[i + 1];
    const reason = getConnectError(project, from, to);
    if (reason) {
      skipped.push({ from, to, reason });
      continue;
    }
    if (createEdge(project, from, to)) created += 1;
    else skipped.push({ from, to, reason: 'Could not create connection' });
  }

  if (created === 0) {
    undoStack.pop();
  } else {
    scheduleAutosave();
  }

  return { created, skipped };
}

/** Sort node ids by canvas position (Y then X) for spatial chain connect */
export function sortIdsSpatially(ids) {
  return (ids || [])
    .map(id => project.nodes.find(n => n.id === id))
    .filter(Boolean)
    .sort((a, b) => {
      if (a.position.y !== b.position.y) return a.position.y - b.position.y;
      return a.position.x - b.position.x;
    })
    .map(n => n.id);
}

/** Delete edge by id */
export function doDeleteEdge(edgeId) {
  if (!project.edges.some(e => e.id === edgeId)) return false;
  pushUndo();
  deleteEdge(project, edgeId);
  scheduleAutosave();
  return true;
}

/**
 * Insert node onto an edge (A→B becomes A→node→B).
 * @param {string} nodeId
 * @param {string} edgeId
 * @param {{ withUndo?: boolean }} [opts] withUndo=false when already inside a drag gesture
 * @returns {{ ok: boolean, reason?: string }}
 */
export function doInsertNodeOnEdge(nodeId, edgeId, opts = {}) {
  const withUndo = opts.withUndo !== false;
  if (withUndo) pushUndo();
  const result = insertNodeOnEdge(project, nodeId, edgeId);
  if (!result.ok) {
    if (withUndo) undoStack.pop();
    return result;
  }
  // Nest only when the cut edge was *inside* a container family:
  // - siblings sharing parentId, or
  // - parent→child edge (source container lists target as child)
  // Do NOT nest when the edge is an external chain between free peers
  // (including container→container), or rewire will steal the new edges (4.12).
  const src = project.nodes.find(n => n.id === result.sourceId);
  const tgt = project.nodes.find(n => n.id === result.targetId);
  let nestParent = null;
  if (src && tgt && src.parentId && src.parentId === tgt.parentId) {
    nestParent = src.parentId;
  } else if (
    src &&
    tgt &&
    src.isContainer &&
    Array.isArray(src.children) &&
    src.children.includes(tgt.id)
  ) {
    nestParent = src.id;
  }
  if (nestParent) {
    reparentOnto(project, nodeId, nestParent);
  }
  scheduleAutosave();
  return result;
}

/** Update node title/content from editors */
export function updateNodeField(nodeId, field, value) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || (field !== 'title' && field !== 'content')) return;
  node[field] = value;
  scheduleAutosave();
}

/**
 * Document View spacing for a Head (plain structure settings).
 * Writes to the Head’s settings; keeps project.codeSpacing as legacy mirror
 * when updating the active Head so older paths still read a value.
 * @param {'single'|'double'} mode
 * @param {string|null} [headId] defaults to active Head
 */
export function setCodeSpacing(mode, headId = null) {
  const next = mode === 'single' ? 'single' : 'double';
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (head && head.isHead) {
    const settings = ensureHeadSettings(head);
    if (settings.codeSpacing === next) {
      // Still mirror project-level for migration compatibility
      if (id === project.activeHeadId) project.codeSpacing = next;
      return next;
    }
    pushUndo();
    settings.codeSpacing = next;
    if (id === project.activeHeadId) project.codeSpacing = next;
    scheduleAutosave();
    return next;
  }
  // No Head: fall back to project-level only
  if (project.codeSpacing === next) return project.codeSpacing;
  pushUndo();
  project.codeSpacing = next;
  scheduleAutosave();
  return project.codeSpacing;
}

/**
 * Spacing for a Head (or active Head / project fallback).
 * @param {string|null} [headId]
 */
export function getCodeSpacing(headId = null) {
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  return resolveHeadAssemblySettings(project, head).codeSpacing;
}

/**
 * Indent size (spaces per hierarchy level) for plain assembly.
 * @param {number} size
 * @param {string|null} [headId] defaults to active Head
 */
export function setIndentSize(size, headId = null) {
  const n = Number(size);
  const next =
    Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_INDENT_SIZE;
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;
  const settings = ensureHeadSettings(head);
  if (settings.indentSize === next) return next;
  pushUndo();
  settings.indentSize = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {number}
 */
export function getIndentSize(headId = null) {
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  return resolveHeadAssemblySettings(project, head).indentSize;
}

/**
 * Full plain-structure settings for a Head (spacing + indent + indent help).
 * @param {string|null} [headId]
 */
export function getHeadAssemblySettings(headId = null) {
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  return resolveHeadAssemblySettings(project, head);
}

/**
 * Set Head document type (plain | json | yaml | markdown).
 * Re-interprets the graph under the new type; content is preserved.
 * @param {string} documentType
 * @param {string|null} [headId] defaults to active Head
 * @returns {string|null} normalized type, or null if no Head
 */
export function setDocumentType(documentType, headId = null) {
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;

  const next = normalizeDocumentType(documentType);
  if (head.documentType === next) return next;
  pushUndo();
  head.documentType = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {string}
 */
export function getDocumentType(headId = null) {
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head) return 'plain';
  return normalizeDocumentType(head.documentType);
}

/**
 * Opt-in Plain Text first-line indent help (ticket 3.6).
 * @param {boolean} enabled
 * @param {string|null} [headId]
 * @returns {boolean|null}
 */
export function setPlainIndentHelp(enabled, headId = null) {
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;
  const next = enabled === true;
  const settings = ensureHeadSettings(head);
  if (settings.plainIndentHelp === next) return next;
  pushUndo();
  settings.plainIndentHelp = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {boolean}
 */
export function getPlainIndentHelp(headId = null) {
  return getHeadAssemblySettings(headId).plainIndentHelp === true;
}

/**
 * JSON layout for a Head: pretty (multi-line) or compact (single-line).
 * Global for that Head’s JSON Document View output.
 * @param {'pretty'|'compact'} layout
 * @param {string|null} [headId]
 * @returns {'pretty'|'compact'|null}
 */
export function setJsonLayout(layout, headId = null) {
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;
  const next =
    String(layout || '').toLowerCase() === 'compact' ? 'compact' : 'pretty';
  const settings = ensureHeadSettings(head);
  if (settings.jsonLayout === next) return next;
  pushUndo();
  settings.jsonLayout = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {'pretty'|'compact'}
 */
export function getJsonLayout(headId = null) {
  return getHeadAssemblySettings(headId).jsonLayout === 'compact'
    ? 'compact'
    : 'pretty';
}

/**
 * Ensure node.settings object exists (in-place).
 * @param {object} node
 */
export function ensureNodeSettings(node) {
  if (!node) return null;
  if (!node.settings || typeof node.settings !== 'object') {
    node.settings = {};
  }
  return node.settings;
}

/**
 * Toggle JSON object {} ↔ array [] on a node (ticket 3.2).
 * Stored as node.settings.jsonIsArray.
 * @param {string} nodeId
 * @returns {boolean|null} new jsonIsArray value, or null if node missing
 */
export function toggleJsonIsArray(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const settings = ensureNodeSettings(node);
  pushUndo();
  settings.jsonIsArray = settings.jsonIsArray !== true;
  scheduleAutosave();
  return settings.jsonIsArray === true;
}

/**
 * Set JSON array flag explicitly.
 * @param {string} nodeId
 * @param {boolean} isArray
 * @returns {boolean|null}
 */
export function setJsonIsArray(nodeId, isArray) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const settings = ensureNodeSettings(node);
  const next = isArray === true;
  if (settings.jsonIsArray === next) return next;
  pushUndo();
  settings.jsonIsArray = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string} nodeId
 * @returns {boolean}
 */
export function getJsonIsArray(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || !node.settings) return false;
  return node.settings.jsonIsArray === true;
}

/**
 * Toggle YAML mapping ↔ sequence on a node (ticket 3.3).
 * Stored as node.settings.yamlIsSequence.
 * @param {string} nodeId
 * @returns {boolean|null}
 */
export function toggleYamlIsSequence(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const settings = ensureNodeSettings(node);
  pushUndo();
  settings.yamlIsSequence = settings.yamlIsSequence !== true;
  scheduleAutosave();
  return settings.yamlIsSequence === true;
}

/**
 * @param {string} nodeId
 * @param {boolean} isSequence
 * @returns {boolean|null}
 */
export function setYamlIsSequence(nodeId, isSequence) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const settings = ensureNodeSettings(node);
  const next = isSequence === true;
  if (settings.yamlIsSequence === next) return next;
  pushUndo();
  settings.yamlIsSequence = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string} nodeId
 * @returns {boolean}
 */
export function getYamlIsSequence(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || !node.settings) return false;
  return node.settings.yamlIsSequence === true;
}

/**
 * Set Markdown titleType on a node (independent of contentType).
 * @param {string} nodeId
 * @param {string} titleType
 * @returns {string|null} normalized type, or null if node missing
 */
export function setTitleType(nodeId, titleType) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const next = normalizeTitleType(titleType);
  if (normalizeTitleType(node.titleType) === next) return next;
  pushUndo();
  node.titleType = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string} nodeId
 * @returns {string}
 */
export function getTitleType(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return 'h1';
  return normalizeTitleType(node.titleType);
}

/**
 * Set Markdown contentType on a node (independent of titleType).
 * @param {string} nodeId
 * @param {string} contentType
 * @returns {string|null}
 */
export function setContentType(nodeId, contentType) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const next = normalizeContentType(contentType);
  if (normalizeContentType(node.contentType) === next) return next;
  pushUndo();
  node.contentType = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string} nodeId
 * @returns {string}
 */
export function getContentType(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return 'paragraph';
  return normalizeContentType(node.contentType);
}

/**
 * Set Markdown containerType (none | ul | ol). Independent of title/content types.
 * Meaningful when the node is a container; stored on all nodes for simplicity.
 * @param {string} nodeId
 * @param {string} containerType
 * @returns {string|null}
 */
export function setContainerType(nodeId, containerType) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const next = normalizeContainerType(containerType);
  if (normalizeContainerType(node.containerType) === next) return next;
  pushUndo();
  node.containerType = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string} nodeId
 * @returns {string}
 */
export function getContainerType(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return 'none';
  return normalizeContainerType(node.containerType);
}

/** Store measured height after render */
export function doSetNodeHeight(nodeId, height) {
  setNodeHeight(project, nodeId, height);
}

/** Get assembled code */
export function getCodeView() {
  return assemble(project);
}

/** Get reachable set */
export function getReachable() {
  return getReachableNodes(project);
}

/** Toggle Document View open flag */
export function toggleCodeView() {
  project.codeViewOpen = !project.codeViewOpen;
  scheduleAutosave();
  return project.codeViewOpen;
}

/** Set Document View open */
export function setCodeViewOpen(open) {
  project.codeViewOpen = !!open;
  scheduleAutosave();
}

/** Toggle show titles in Document View */
export function toggleShowTitles() {
  project.showTitlesInCodeView = !project.showTitlesInCodeView;
  scheduleAutosave();
  return project.showTitlesInCodeView;
}

/** Undo last action */
export function undo() {
  if (undoStack.length === 0) return false;
  project = JSON.parse(undoStack.pop());
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return true;
}

/** Save project name */
export function saveName(name) {
  project.name = name || 'untitled';
  scheduleAutosave();
}

/** Reset to empty project */
export function newProject() {
  pushUndo();
  project = createProject();
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  clearAutosave();
  return project;
}

/** Load project from parsed object/string */
export function loadIntoState(data) {
  project = loadProject(data);
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  undoStack = [];
  scheduleAutosave();
  return project;
}

/** Restore from localStorage autosave if present */
export function tryRestoreAutosave() {
  const saved = loadAutosave();
  if (!saved) return false;
  project = saved;
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  undoStack = [];
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
  return true;
}

export function markDirty() {
  scheduleAutosave();
}
