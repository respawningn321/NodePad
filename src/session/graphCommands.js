/**
 * Graph / connect commands — edges, chain connect, create-and-connect,
 * node create/delete/duplicate (session-framed with undo + autosave).
 *
 * Nest/Unparent/Insert-into-connection policy lives in structuralDrop.js;
 * this module owns free-canvas connect and node lifecycle.
 */

import { snapToGrid } from '../model/project.js';
import {
  createNode,
  createPlanNode,
  deleteNode,
  duplicateNode,
  isHeadNode
} from '../model/node.js';
import { isContextLayerNode, isDocumentLayerNode } from '../model/layers.js';
import {
  createEdge,
  deleteEdge,
  getConnectError,
  disconnectBoundaryEdges,
  isPathPortOccupied
} from '../model/edge.js';
import {
  createAttachEdge,
  createLinkEdge,
  getAttachError,
  getLinkError,
  plansDetachedByDeleting
} from '../model/contextEdges.js';
import { attachChild } from '../model/hierarchy.js';
import {
  ensureChildInWell,
  fitContainerAndAncestors,
  DEFAULT_NODE_H
} from '../model/containerGeometry.js';
import {
  getProject,
  pushUndo,
  popUndo,
  scheduleAutosave,
  resolveSelectionIds,
  applySelectionAfterCommand
} from './store.js';
import { openTab, pruneOpenTabs } from './documentCommands.js';

/** Create a new node at canvas position (already snapped) */
export function addNode(x, y, title = '', content = '') {
  const project = getProject();
  pushUndo();
  const node = createNode(project, snapToGrid(x), snapToGrid(y), title, content);
  applySelectionAfterCommand([node.id]);
  scheduleAutosave();
  return node;
}

/** Create a Plan Node (context layer) and turn Plans visibility on. */
export function addPlan(x, y, title = '', content = '') {
  const project = getProject();
  pushUndo();
  const node = createPlanNode(project, snapToGrid(x), snapToGrid(y), title, content);
  applySelectionAfterCommand([node.id]);
  scheduleAutosave();
  return node;
}

/**
 * Delete all selected nodes (and their incident edges).
 * @param {string[]} [ids] optional override (menu-captured selection)
 * @returns {{ ok: boolean, count: number, detachedPlans: number }}
 */
export function doDeleteSelected(ids) {
  const project = getProject();
  if (Array.isArray(ids) && ids.length === 0) {
    return { ok: false, count: 0, detachedPlans: 0 };
  }
  const list = resolveSelectionIds(ids);
  if (list.length === 0) {
    return { ok: false, count: 0, detachedPlans: 0 };
  }
  const detachedPlans = plansDetachedByDeleting(project, list);
  pushUndo();
  for (const id of list) deleteNode(project, id);
  pruneOpenTabs();
  // If active was reassigned to another Head, keep a tab open for it
  if (project.activeHeadId) openTab(project.activeHeadId);
  applySelectionAfterCommand([]);
  scheduleAutosave();
  return { ok: true, count: list.length, detachedPlans };
}

/** Delete a specific node */
export function doDeleteNode(nodeId) {
  if (!nodeId) return { ok: false, count: 0, detachedPlans: 0 };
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
  const project = getProject();
  const list = resolveSelectionIds(ids);
  if (list.length === 0) return null;
  pushUndo();
  const copies = [];
  for (const id of list) {
    const copy = duplicateNode(project, id);
    if (copy) copies.push(copy);
  }
  if (copies.length === 0) {
    popUndo();
    return null;
  }
  applySelectionAfterCommand(copies.map(c => c.id));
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
 * @returns {{ ok: boolean, count: number, bridged: number, empty?: boolean }}
 */
export function doDisconnectSelection(ids) {
  const project = getProject();
  if (Array.isArray(ids) && ids.length === 0) {
    return { ok: false, count: 0, bridged: 0, empty: true };
  }
  const list = resolveSelectionIds(ids);
  if (list.length === 0) {
    return { ok: false, count: 0, bridged: 0, empty: true };
  }
  pushUndo();
  const { removed, bridged } = disconnectBoundaryEdges(project, list, {
    bridge: true
  });
  if (removed === 0) {
    popUndo();
    return { ok: false, count: 0, bridged: 0 };
  }
  scheduleAutosave();
  return { ok: true, count: removed, bridged };
}

/**
 * Try to connect two nodes with undo. Defaults to bottom → top.
 * @param {{ sourcePort?: string, targetPort?: string }} [opts]
 * @returns {{ ok: boolean, reason?: string }}
 */
export function tryConnect(sourceId, targetId, opts = {}) {
  const project = getProject();
  const reason = getConnectError(project, sourceId, targetId, opts);
  if (reason) return { ok: false, reason };

  pushUndo();
  const success = createEdge(project, sourceId, targetId, opts);
  if (!success) {
    popUndo();
    return { ok: false, reason: 'Could not create connection' };
  }
  scheduleAutosave();
  return { ok: true };
}

/**
 * Attach a Plan to a document node (order-independent). Path handles stay
 * on tryConnect — this is the attach-role command.
 * @returns {{ ok: boolean, reason?: string }}
 */
export function tryAttach(aId, bId) {
  const project = getProject();
  const reason = getAttachError(project, aId, bId);
  if (reason) return { ok: false, reason };

  pushUndo();
  const success = createAttachEdge(project, aId, bId);
  if (!success) {
    popUndo();
    return { ok: false, reason: 'Could not attach' };
  }
  scheduleAutosave();
  return { ok: true };
}

function splitSelection(project, ids) {
  const docs = [];
  const plans = [];
  const loosePlans = [];
  const seen = new Set();
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    const node = project.nodes.find(n => n.id === id);
    if (!node) continue;
    seen.add(id);
    if (isContextLayerNode(node)) {
      plans.push(id);
      if (!node.parentId) loosePlans.push(id);
    } else if (isDocumentLayerNode(node)) {
      docs.push(id);
    }
  }
  return { docs, plans, loosePlans };
}

/**
 * Node-menu Attach visibility: at least one loose Plan and one document node.
 * Nested Plans cannot Attach, so they do not count.
 * @returns {{ show: boolean, count: number }}
 */
export function attachMenuEligibility(project, ids) {
  const { docs, plans, loosePlans } = splitSelection(project, ids);
  return {
    show: loosePlans.length >= 1 && docs.length >= 1,
    count: docs.length + plans.length
  };
}

/**
 * Node-menu Link visibility: two or more loose Plans. Nested Plans cannot Link.
 * @returns {{ show: boolean, count: number }}
 */
export function linkMenuEligibility(project, ids) {
  const { loosePlans } = splitSelection(project, ids);
  return {
    show: loosePlans.length >= 2,
    count: loosePlans.length
  };
}

/**
 * Node-menu Connect visibility. Document-only selection; pair Connect is
 * exactly two nodes, order/spatial chains are two or more.
 * @returns {{ showPair: boolean, showChain: boolean, count: number }}
 */
export function connectMenuEligibility(project, ids) {
  const { docs, plans } = splitSelection(project, ids);
  const documentOnly = plans.length === 0 && docs.length >= 2;
  return {
    showPair: documentOnly && docs.length === 2,
    showChain: documentOnly,
    count: docs.length
  };
}

/**
 * Attach every selected Plan to every selected document node.
 * @returns {{ ok: boolean, created?: number, reason?: string }}
 */
export function tryAttachSelection(ids) {
  const project = getProject();
  const list = resolveSelectionIds(ids);
  const { plans, docs } = splitSelection(project, list);
  if (plans.length === 0 || docs.length === 0) {
    return { ok: false, reason: 'Select a Plan and a document node to attach' };
  }

  pushUndo();
  let created = 0;
  let lastReason = null;
  for (const planId of plans) {
    for (const docId of docs) {
      const reason = getAttachError(project, planId, docId);
      if (reason) {
        lastReason = reason;
        continue;
      }
      if (createAttachEdge(project, planId, docId)) created += 1;
    }
  }
  if (created === 0) {
    popUndo();
    return { ok: false, reason: lastReason || 'Could not attach' };
  }
  scheduleAutosave();
  return { ok: true, created };
}

/**
 * Link two Plans (order-independent uniqueness). Path handles stay on
 * tryConnect; attach stays on tryAttach.
 * @returns {{ ok: boolean, reason?: string }}
 */
export function tryLink(aId, bId) {
  const project = getProject();
  const reason = getLinkError(project, aId, bId);
  if (reason) return { ok: false, reason };

  pushUndo();
  const success = createLinkEdge(project, aId, bId);
  if (!success) {
    popUndo();
    return { ok: false, reason: 'Could not link' };
  }
  scheduleAutosave();
  return { ok: true };
}

/**
 * Link every unique pair of selected Plans.
 * @returns {{ ok: boolean, created?: number, reason?: string }}
 */
export function tryLinkSelection(ids) {
  const project = getProject();
  const list = resolveSelectionIds(ids);
  const { plans } = splitSelection(project, list);
  if (plans.length < 2) {
    return { ok: false, reason: 'Select two Plans to link' };
  }

  pushUndo();
  let created = 0;
  let lastReason = null;
  for (let i = 0; i < plans.length; i++) {
    for (let j = i + 1; j < plans.length; j++) {
      const reason = getLinkError(project, plans[i], plans[j]);
      if (reason) {
        lastReason = reason;
        continue;
      }
      if (createLinkEdge(project, plans[i], plans[j])) created += 1;
    }
  }
  if (created === 0) {
    popUndo();
    return { ok: false, reason: lastReason || 'Could not link' };
  }
  scheduleAutosave();
  return { ok: true, created };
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
  const project = getProject();
  const from = project.nodes.find(n => n.id === fromNodeId);
  if (!from) return { ok: false, reason: 'Node not found' };
  if (isContextLayerNode(from)) {
    return { ok: false };
  }
  if (handleType !== 'bottom' && handleType !== 'top') {
    return { ok: false, reason: 'Invalid handle' };
  }

  // Origin-side capacity before we allocate a node (fail closed, no undo frame)
  if (handleType === 'bottom') {
    if (isPathPortOccupied(project, fromNodeId, 'bottom')) {
      return {
        ok: false,
        reason: 'Already has an outgoing connection (one per node)'
      };
    }
  } else {
    if (isHeadNode(project, from)) {
      return {
        ok: false,
        reason: 'Heads cannot receive connections — connect downward from a Head'
      };
    }
    if (isPathPortOccupied(project, fromNodeId, 'top')) {
      return {
        ok: false,
        reason: 'Already has an incoming connection (one per node)'
      };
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
    popUndo();
    return { ok: false, reason };
  }

  if (!createEdge(project, sourceId, targetId)) {
    project.nodes = project.nodes.filter(n => n.id !== node.id);
    popUndo();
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

  applySelectionAfterCommand([node.id], {
    editingId: node.id,
    editingField: 'body'
  });
  scheduleAutosave();
  return { ok: true, node };
}

/**
 * Create the next node below `fromNodeId` and connect current → new (ticket 4.15).
 * Used by Ctrl/Cmd+Enter while editing.
 * @returns {{ ok: boolean, reason?: string, node?: object }}
 */
export function doCreateNextConnectedNode(fromNodeId) {
  const project = getProject();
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
  const project = getProject();
  const list = (ids || []).filter(Boolean);
  if (list.length < 2) {
    return {
      created: 0,
      skipped: [{ from: null, to: null, reason: 'Need at least two nodes' }]
    };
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
    popUndo();
  } else {
    scheduleAutosave();
  }

  return { created, skipped };
}

/** Sort node ids by canvas position (Y then X) for spatial chain connect */
export function sortIdsSpatially(ids) {
  const project = getProject();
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
  const project = getProject();
  if (!project.edges.some(e => e.id === edgeId)) return false;
  pushUndo();
  deleteEdge(project, edgeId);
  scheduleAutosave();
  return true;
}
