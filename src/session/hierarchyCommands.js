/**
 * Hierarchy / container commands — Nest chrome, Group / To File, move, resize,
 * collapse, apply-indent, Auto-organize. Session-framed with undo + autosave.
 *
 * Graph topology for Structural drop (Unparent / Insert / Nest) is applied via
 * structuralDrop.applyStructuralDrop; this module owns store-backed commands
 * for menus, gestures (move/resize), and wrap actions.
 */

import {
  moveNode,
  setNodeHeight,
  isHeadNode,
  isHiddenOnCanvas,
  isPlanContainer
} from '../model/node.js';
import { isContextLayerNode } from '../model/layers.js';
import { snapToGrid } from '../model/project.js';
import {
  pushNodesForExpand,
  reverseExpandPushes,
  measureNodeHeightFromDom
} from '../model/layout.js';
import {
  setContainerFlag,
  wrapNodesInContainer,
  promoteHeadToFile,
  ensureHierarchyFields,
  getDescendantIds,
  isHiddenByCollapse,
  removeFromContainer,
  planEdgesWerePromoted
} from '../model/hierarchy.js';
import {
  fitContainerAndAncestors,
  expandDragIds,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H,
  CONTAINER_MIN_W,
  CONTAINER_MIN_H,
  getMinContainerFrameHeight
} from '../model/containerGeometry.js';
import { autoOrganize } from '../model/autoOrganize.js';
import {
  getProject,
  getSelectedIds,
  pushUndo,
  popUndo,
  scheduleAutosave,
  resolveSelectionIds,
  applySelectionAfterCommand,
  filterSelection
} from './store.js';

/** Move a node (no undo — used during drag; snap/commit separately) */
export function doMoveNode(nodeId, x, y) {
  moveNode(getProject(), nodeId, x, y);
}

/** Commit drag with snap + undo snapshot taken at drag start via beginGesture */
export function commitMoveNode(nodeId, x, y) {
  const project = getProject();
  moveNode(project, nodeId, snapToGrid(x), snapToGrid(y));
  fitContainerAndAncestors(project, nodeId);
  scheduleAutosave();
}

/** Move several nodes by the same delta (group drag frame) */
export function doMoveNodes(positions) {
  const project = getProject();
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
  const project = getProject();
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
  const project = getProject();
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
  const project = getProject();
  return expandDragIds(
    project,
    ids && ids.length ? ids : resolveSelectionIds(null)
  );
}

/**
 * Mark / unmark a node as a container (right-click “Set as container”).
 */
export function doSetAsContainer(nodeId, isContainer = true) {
  const project = getProject();
  if (!nodeId) return false;
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || isContextLayerNode(node)) return false;
  ensureHierarchyFields(node);
  if (!!node.isContainer === !!isContainer) return true;
  pushUndo();
  if (!setContainerFlag(project, nodeId, isContainer)) {
    popUndo();
    return false;
  }
  scheduleAutosave();
  return true;
}

/**
 * Remove node(s) from their parent container (right-click or modifier-drag out).
 * @param {string|string[]} [ids]
 * @returns {number} count removed
 */
export function doRemoveFromContainer(ids) {
  const project = getProject();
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
 * Live-resize a node (no undo per frame; beginGesture at resize start).
 * Containers: marks `manualSize` so auto-fit becomes grow-only (ticket 4.8).
 */
export function doResizeNode(nodeId, width, height) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);
  const minW = node.isContainer ? CONTAINER_MIN_W : 160;
  const minH = node.isContainer
    ? getMinContainerFrameHeight(node, !!node.isHead)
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
  const project = getProject();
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
  const project = getProject();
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
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return false;
  ensureHierarchyFields(node);
  if (!node.isContainer) return false;
  pushUndo();
  node.applyIndentation = node.applyIndentation === false;
  scheduleAutosave();
  return true;
}

function failHierarchy(reason) {
  return { ok: false, reason };
}

function okHierarchy(node, extra = {}) {
  return { ok: true, node, promoted: extra.promoted === true };
}

function documentAndHeads(project, ids) {
  const documentIds = [];
  const heads = [];
  const seen = new Set();
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    const n = project.nodes.find(x => x.id === id);
    if (!n || isContextLayerNode(n)) continue;
    seen.add(id);
    documentIds.push(id);
    if (isHeadNode(project, n)) heads.push(id);
  }
  return { documentIds, heads };
}

function planSelection(project, ids) {
  const planIds = [];
  let hasPlanContainer = false;
  const seen = new Set();
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    const n = project.nodes.find(x => x.id === id);
    if (!n || !isContextLayerNode(n)) continue;
    seen.add(id);
    if (isPlanContainer(n)) hasPlanContainer = true;
    planIds.push(id);
  }
  return { planIds, hasPlanContainer };
}

/**
 * Node-menu Group visibility. Plan-only (no Plan container in the selection)
 * → Plan container. Document nodes with no Head → Group container. Heads
 * hide Group (To File is the wrap, or the command refuses).
 * @returns {{ show: boolean, kind: 'group'|'plan-container', count: number }}
 */
export function groupMenuEligibility(project, ids) {
  const { documentIds, heads } = documentAndHeads(project, ids);
  const { planIds, hasPlanContainer } = planSelection(project, ids);
  if (documentIds.length === 0) {
    return {
      show: planIds.length >= 1 && !hasPlanContainer,
      kind: 'plan-container',
      count: planIds.length
    };
  }
  return {
    show: heads.length === 0,
    kind: 'group',
    count: documentIds.length
  };
}

/**
 * Node-menu To File visibility. Matches doSelectionToFile: at least one
 * document node, at most one Head.
 * @returns {{ show: boolean, count: number, headCount: number }}
 */
export function toFileMenuEligibility(project, ids) {
  const { documentIds, heads } = documentAndHeads(project, ids);
  return {
    show: documentIds.length >= 1 && heads.length <= 1,
    count: documentIds.length,
    headCount: heads.length
  };
}

/**
 * Multi-select → Group: wrap non-Head document nodes in a Group container.
 * All-Plan selection → wrap loose Plan Nodes in a Plan container.
 * One Head in the selection → To File (promote). Two or more Heads → refuse.
 * Plan containers in an all-Plan selection → refuse.
 * @returns {{ ok: boolean, reason?: string, node?: object, promoted?: boolean }}
 */
export function doGroupSelection(ids) {
  const project = getProject();
  const list = resolveSelectionIds(ids);
  const { documentIds, heads } = documentAndHeads(project, list);
  if (documentIds.length === 0) {
    const { planIds, hasPlanContainer } = planSelection(project, list);
    if (hasPlanContainer) {
      return failHierarchy('nested-plan-container');
    }
    if (planIds.length === 0) {
      return failHierarchy('empty');
    }
    pushUndo();
    const container = wrapNodesInContainer(project, planIds, {
      asHead: false,
      asPlanContainer: true,
      title: ''
    });
    if (!container) {
      popUndo();
      return failHierarchy('empty');
    }
    applySelectionAfterCommand([container.id]);
    scheduleAutosave();
    return okHierarchy(container, { promoted: planEdgesWerePromoted() });
  }
  if (heads.length >= 2) {
    return failHierarchy('multi-head');
  }
  if (heads.length === 1) {
    return doSelectionToFile(list);
  }
  pushUndo();
  const container = wrapNodesInContainer(project, documentIds, {
    asHead: false,
    title: 'Group'
  });
  if (!container) {
    popUndo();
    return failHierarchy('empty');
  }
  applySelectionAfterCommand([container.id]);
  scheduleAutosave();
  return okHierarchy(container, { promoted: planEdgesWerePromoted() });
}

/**
 * Multi-select → To File: promote the selected Head, or mint a sealed File.
 * Two or more Heads → refuse.
 * @returns {{ ok: boolean, reason?: string, node?: object, promoted?: boolean }}
 */
export function doSelectionToFile(ids) {
  const project = getProject();
  const list = resolveSelectionIds(ids);
  const { documentIds, heads } = documentAndHeads(project, list);
  if (documentIds.length === 0) {
    return failHierarchy('empty');
  }
  if (heads.length >= 2) {
    return failHierarchy('multi-head');
  }
  pushUndo();
  const promoted = heads.length === 1;
  const file = promoted
    ? promoteHeadToFile(project, heads[0], documentIds)
    : wrapNodesInContainer(project, documentIds, {
        asHead: true,
        title: ''
      });
  if (!file) {
    popUndo();
    return failHierarchy('empty');
  }
  applySelectionAfterCommand([file.id]);
  scheduleAutosave();
  return okHierarchy(file, { promoted });
}

/** Whether a node should be interactive/visible on the canvas. */
export function isNodeCanvasVisible(nodeId) {
  return !isHiddenOnCanvas(getProject(), nodeId);
}

/**
 * Toggle collapse. On expand, caller should render then call finishExpandLayout.
 * On collapse, reverse expand pushes immediately.
 * Containers: children stay in the model but are hidden while collapsed (2.2).
 */
export function doToggleCollapse(nodeId) {
  const project = getProject();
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
    filterSelection(id => !hidden.has(id));
  }
  scheduleAutosave();
  return { expanded: false, nodeId };
}

/**
 * After expanding + first paint, measure height and push neighbors.
 * Call after renderAllNodes so DOM height is real.
 */
export function finishExpandLayout(nodeId) {
  const project = getProject();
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

/** Store measured height after render */
export function doSetNodeHeight(nodeId, height) {
  setNodeHeight(getProject(), nodeId, height);
}

/**
 * One-click tidy: align + even spacing on the document layer.
 * Selection if any, else the Active Head’s document path. Plans stay put.
 * @param {string[]} [ids] optional override (captured selection, or [] for path)
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   scope?: string,
 *   moved?: number,
 *   ids?: string[]
 * }}
 */
export function doAutoOrganize(ids) {
  const project = getProject();
  const list = Array.isArray(ids) ? ids : getSelectedIds();
  pushUndo();
  const result = autoOrganize(project, { selectedIds: list });
  if (!result.ok || !result.moved) {
    popUndo();
    return result;
  }
  scheduleAutosave();
  return result;
}
