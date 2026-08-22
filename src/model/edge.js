/**
 * Edge helpers + validation
 */

import { isHeadNode, isFileContainer, enclosingFileId } from './node.js';
import {
  LAYER_DOCUMENT,
  LAYER_CONTEXT,
  ROLE_PATH,
  ROLE_ATTACH,
  ROLE_LINK,
  isDocumentLayerNode,
  isContextLayerNode,
  isDocumentPathEdge,
  isContextAttachEdge,
  isContextLinkEdge,
  documentPathEdges
} from './layers.js';

let _nextEdgeId = 1;

export function resetEdgeIdCounter(maxId = 0) {
  _nextEdgeId = maxId + 1;
}

export function nextEdgeId() {
  return 'e' + (_nextEdgeId++);
}

function newPathEdge(source, target) {
  return {
    id: nextEdgeId(),
    source,
    target,
    layer: LAYER_DOCUMENT,
    role: ROLE_PATH
  };
}

function newAttachEdge(planId, documentId) {
  return {
    id: nextEdgeId(),
    source: planId,
    target: documentId,
    layer: LAYER_CONTEXT,
    role: ROLE_ATTACH
  };
}

function newLinkEdge(sourceId, targetId) {
  return {
    id: nextEdgeId(),
    source: sourceId,
    target: targetId,
    layer: LAYER_CONTEXT,
    role: ROLE_LINK
  };
}

/**
 * Split a pair into Plan + document node, or null if they are not that pair.
 * @returns {{ plan: object, document: object }|null}
 */
function attachEndpoints(project, aId, bId) {
  const a = project.nodes.find(n => n.id === aId);
  const b = project.nodes.find(n => n.id === bId);
  if (!a || !b) return null;
  if (isContextLayerNode(a) && isDocumentLayerNode(b)) {
    return { plan: a, document: b };
  }
  if (isDocumentLayerNode(a) && isContextLayerNode(b)) {
    return { plan: b, document: a };
  }
  return null;
}

/** Sync edge id counter after loading a project */
export function syncEdgeIdCounterFromProject(project) {
  let max = 0;
  for (const edge of project.edges) {
    const m = /^e(\d+)$/.exec(edge.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  resetEdgeIdCounter(max);
}

/**
 * Why a connection would fail, or null if allowed.
 * Rules: bottom→top, max one incoming, max one outgoing, no Head target,
 * no cycles, no duplicates. Linear chain topology.
 *
 * Messages are short and human-readable (leave-app / connect feedback).
 */
export function getConnectError(project, sourceId, targetId) {
  if (sourceId === targetId) {
    return 'A node cannot connect to itself';
  }

  const sourceNode = project.nodes.find(n => n.id === sourceId);
  const targetNode = project.nodes.find(n => n.id === targetId);
  if (!sourceNode || !targetNode) return 'Node not found';

  if (!isDocumentLayerNode(sourceNode) || !isDocumentLayerNode(targetNode)) {
    return 'Only document nodes can join the document path';
  }

  const path = documentPathEdges(project);

  if (path.some(e => e.source === sourceId && e.target === targetId)) {
    return 'That connection already exists';
  }

  // Source already has an outgoing path? (one output max)
  if (path.some(e => e.source === sourceId)) {
    return 'Already has an outgoing connection (one per node)';
  }

  // Target already has an incoming path? (one input max)
  if (path.some(e => e.target === targetId)) {
    return 'Already has an incoming connection (one per node)';
  }

  // Head nodes cannot be connection targets (no top handle)
  if (isHeadNode(project, targetNode)) {
    return 'Heads cannot receive connections — connect downward from a Head';
  }

  if (isFileContainer(sourceNode) || isFileContainer(targetNode)) {
    return 'File containers have no document path in or out';
  }

  const srcFile = enclosingFileId(project, sourceId);
  const tgtFile = enclosingFileId(project, targetId);
  if (srcFile !== tgtFile && (srcFile || tgtFile)) {
    return 'Document path cannot leave a File';
  }

  if (wouldCreateCycle(project, sourceId, targetId)) {
    return 'That link would create a loop';
  }

  return null;
}

/** Create a new edge with validation (source bottom → target top) */
export function createEdge(project, sourceId, targetId) {
  if (getConnectError(project, sourceId, targetId)) return false;

  project.edges.push(newPathEdge(sourceId, targetId));
  return true;
}

/**
 * Why an attach would fail, or null if allowed.
 * Attach is Plan ↔ document only, many-to-many, stored Plan → document.
 */
export function getAttachError(project, aId, bId) {
  if (aId === bId) {
    return 'A node cannot attach to itself';
  }

  const a = project.nodes.find(n => n.id === aId);
  const b = project.nodes.find(n => n.id === bId);
  if (!a || !b) return 'Node not found';

  const ends = attachEndpoints(project, aId, bId);
  if (!ends) {
    return 'Attach links a Plan to a document node';
  }

  if (ends.plan.parentId) {
    return 'Nested Plans cannot Attach';
  }

  const already = (project.edges || []).some(e => {
    if (!isContextAttachEdge(e)) return false;
    return (
      (e.source === ends.plan.id && e.target === ends.document.id) ||
      (e.source === ends.document.id && e.target === ends.plan.id)
    );
  });
  if (already) {
    return 'That Plan is already attached to this node';
  }

  return null;
}

/** Create a context+attach edge (always stored Plan → document). */
export function createAttachEdge(project, aId, bId) {
  if (getAttachError(project, aId, bId)) return false;
  const ends = attachEndpoints(project, aId, bId);
  if (!ends) return false;
  project.edges.push(newAttachEdge(ends.plan.id, ends.document.id));
  return true;
}

/**
 * Why a Plan↔Plan link would fail, or null if allowed.
 * Free-form: no path topology (cycles and many links per Plan are fine).
 */
export function getLinkError(project, aId, bId) {
  if (aId === bId) {
    return 'A node cannot link to itself';
  }

  const a = project.nodes.find(n => n.id === aId);
  const b = project.nodes.find(n => n.id === bId);
  if (!a || !b) return 'Node not found';

  if (!isContextLayerNode(a) || !isContextLayerNode(b)) {
    return 'Link joins two Plans';
  }

  if (a.parentId || b.parentId) {
    return 'Nested Plans cannot Link';
  }

  const already = (project.edges || []).some(e => {
    if (!isContextLinkEdge(e)) return false;
    return (
      (e.source === aId && e.target === bId) ||
      (e.source === bId && e.target === aId)
    );
  });
  if (already) {
    return 'Those Plans are already linked';
  }

  return null;
}

/** Create a context+link edge between two Plans. */
export function createLinkEdge(project, aId, bId) {
  if (getLinkError(project, aId, bId)) return false;
  project.edges.push(newLinkEdge(aId, bId));
  return true;
}

function emptyPromoteStats() {
  return { attachMoved: 0, linkMoved: 0, linkDropped: 0 };
}

/**
 * Move a nested Plan's Attach/Link onto its Plan container (union).
 * Strips the child. Drops Links that are now internal to the container.
 * @returns {{ attachMoved: number, linkMoved: number, linkDropped: number }}
 */
export function promotePlanEdgesToContainer(project, containerId, childId) {
  const stats = emptyPromoteStats();
  if (!project || !containerId || !childId || containerId === childId) {
    return stats;
  }
  const container = project.nodes.find(n => n.id === containerId);
  if (!container) return stats;

  const family = new Set([containerId, ...(container.children || [])]);
  family.add(childId);

  const attachTargets = [];
  const seenDocs = new Set();
  const linkOthers = [];
  const seenOthers = new Set();
  const next = [];

  for (const edge of project.edges || []) {
    if (isContextAttachEdge(edge)) {
      if (edge.source !== childId && edge.target !== childId) {
        next.push(edge);
        continue;
      }
      const ends = attachEndpoints(project, edge.source, edge.target);
      if (ends && ends.plan.id === childId && !seenDocs.has(ends.document.id)) {
        seenDocs.add(ends.document.id);
        attachTargets.push(ends.document.id);
      }
      continue;
    }
    if (isContextLinkEdge(edge)) {
      if (edge.source !== childId && edge.target !== childId) {
        next.push(edge);
        continue;
      }
      const other = edge.source === childId ? edge.target : edge.source;
      if (family.has(other)) {
        stats.linkDropped += 1;
      } else if (!seenOthers.has(other)) {
        seenOthers.add(other);
        linkOthers.push(other);
      }
      continue;
    }
    next.push(edge);
  }

  const hasAttach = (planId, docId) =>
    next.some(
      e => isContextAttachEdge(e) && e.source === planId && e.target === docId
    );
  const hasLink = (a, b) =>
    next.some(
      e =>
        isContextLinkEdge(e) &&
        ((e.source === a && e.target === b) || (e.source === b && e.target === a))
    );

  for (const docId of attachTargets) {
    if (!hasAttach(containerId, docId)) {
      next.push(newAttachEdge(containerId, docId));
    }
    stats.attachMoved += 1;
  }
  for (const otherId of linkOthers) {
    if (otherId === containerId || family.has(otherId)) {
      stats.linkDropped += 1;
      continue;
    }
    if (!hasLink(containerId, otherId)) {
      next.push(newLinkEdge(containerId, otherId));
    }
    stats.linkMoved += 1;
  }

  project.edges = next;
  return stats;
}

/**
 * How many Plans would remain (detached) if these nodes were deleted.
 * Plans that are also in the delete set do not count.
 */
export function plansDetachedByDeleting(project, nodeIds) {
  const deleting = new Set((nodeIds || []).filter(Boolean));
  if (deleting.size === 0) return 0;
  const kept = new Set();
  for (const edge of project.edges || []) {
    if (!isContextAttachEdge(edge)) continue;
    const ends = attachEndpoints(project, edge.source, edge.target);
    if (!ends) continue;
    if (deleting.has(ends.document.id) && !deleting.has(ends.plan.id)) {
      kept.add(ends.plan.id);
    }
  }
  return kept.size;
}

/** Delete an edge */
export function deleteEdge(project, edgeId) {
  project.edges = project.edges.filter(e => e.id !== edgeId);
}

/**
 * Insert a free node onto an existing edge: A→B becomes A→node→B.
 * Node must not already have input/output edges. Head cannot be inserted.
 * @returns {{ ok: boolean, reason?: string, sourceId?: string, targetId?: string }}
 */
export function insertNodeOnEdge(project, nodeId, edgeId) {
  const edge = project.edges.find(e => e.id === edgeId);
  if (!edge) return { ok: false, reason: 'Connection not found' };

  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return { ok: false, reason: 'Node not found' };

  if (edge.source === nodeId || edge.target === nodeId) {
    return { ok: false, reason: 'Node is already on this connection' };
  }

  if (isHeadNode(project, node)) {
    return {
      ok: false,
      reason: 'Heads cannot be inserted mid-chain — only free content nodes'
    };
  }

  if (!isDocumentLayerNode(node)) {
    return { ok: false, reason: 'Only document nodes can be inserted on the document path' };
  }

  if (!isDocumentPathEdge(edge)) {
    return { ok: false, reason: 'Only a document path can be split' };
  }

  if (documentPathEdges(project).some(e => e.target === nodeId)) {
    return {
      ok: false,
      reason: 'Already has an incoming connection (one per node)'
    };
  }
  if (documentPathEdges(project).some(e => e.source === nodeId)) {
    return {
      ok: false,
      reason: 'Already has an outgoing connection (one per node)'
    };
  }

  const sourceId = edge.source;
  const targetId = edge.target;

  // Remove A→B, then A→node and node→B (bypass normal create checks carefully)
  deleteEdge(project, edgeId);

  // After removing A→B: source has free out, target has free in, node is free
  project.edges.push(newPathEdge(sourceId, nodeId));
  project.edges.push(newPathEdge(nodeId, targetId));

  return { ok: true, sourceId, targetId };
}

/**
 * Remove boundary edges for a selection and optionally bridge the gap so the
 * remaining chain reconnects (outside→outside) instead of leaving orphans.
 *
 * @param {string[]} ids
 * @param {{ bridge?: boolean }} [opts] bridge defaults true
 * @returns {{ removed: number, bridged: number }}
 */
export function disconnectBoundaryEdges(project, ids, opts = {}) {
  const bridge = opts.bridge !== false;
  const set = new Set((ids || []).filter(Boolean));
  if (set.size === 0) return { removed: 0, bridged: 0 };

  const boundary = documentPathEdges(project).filter(e => {
    const s = set.has(e.source);
    const t = set.has(e.target);
    return (s && !t) || (!s && t);
  });
  if (boundary.length === 0) return { removed: 0, bridged: 0 };

  // Entry sources (outside → selection) and exit targets (selection → outside)
  const entries = []; // { source, target in set }
  const exits = []; // { source in set, target }
  for (const e of boundary) {
    if (!set.has(e.source) && set.has(e.target)) {
      entries.push({ source: e.source, target: e.target, id: e.id });
    } else if (set.has(e.source) && !set.has(e.target)) {
      exits.push({ source: e.source, target: e.target, id: e.id });
    }
  }

  const removeIds = new Set(boundary.map(e => e.id));
  project.edges = project.edges.filter(e => !removeIds.has(e.id));

  let bridged = 0;
  if (bridge) {
    // Pair entry sources with exit targets (linear chain: usually 1+1)
    for (const ent of entries) {
      for (const ex of exits) {
        if (!getConnectError(project, ent.source, ex.target)) {
          project.edges.push(newPathEdge(ent.source, ex.target));
          bridged += 1;
          // One out from entry source, one in to exit target — stop for this pair set
          // After first success from this entry, break inner (source used)
          break;
        }
      }
    }
  }

  return { removed: boundary.length, bridged };
}

/**
 * Bridge around a single node within a family set, then drop edges between
 * `leavingIds` and `familyIds` (used on unparent so the leftover chain rejoins).
 */
export function disconnectFromFamily(project, leavingIds, familyIds) {
  const leaving = new Set(leavingIds || []);
  const family = new Set(familyIds || []);
  if (leaving.size === 0) return { removed: 0, bridged: 0 };

  // Bridge mid-chain: pred (in family, not leaving) → node → succ (in family, not leaving)
  let bridged = 0;
  for (const id of leaving) {
    const preds = documentPathEdges(project)
      .filter(e => e.target === id && family.has(e.source) && !leaving.has(e.source))
      .map(e => e.source);
    const succs = documentPathEdges(project)
      .filter(e => e.source === id && family.has(e.target) && !leaving.has(e.target))
      .map(e => e.target);

    // Remove this node's path edges into/out of the family first (so slots free for bridge)
    project.edges = project.edges.filter(e => {
      if (!isDocumentPathEdge(e)) return true;
      if (e.source !== id && e.target !== id) return true;
      const other = e.source === id ? e.target : e.source;
      // Keep edges that stay entirely outside the family
      if (!family.has(other) && !leaving.has(other)) return true;
      // Drop path edges involving family or other leaving nodes (rebuilt via bridge)
      if (family.has(other) || leaving.has(other)) return false;
      return true;
    });

    for (const p of preds) {
      for (const s of succs) {
        if (!getConnectError(project, p, s)) {
          project.edges.push(newPathEdge(p, s));
          bridged += 1;
        }
      }
    }
  }

  // Final sweep: any remaining cross edges leaving ↔ family
  let removed = 0;
  const before = project.edges.length;
  project.edges = project.edges.filter(e => {
    if (!isDocumentPathEdge(e)) return true;
    const aL = leaving.has(e.source);
    const bL = leaving.has(e.target);
    const aF = family.has(e.source);
    const bF = family.has(e.target);
    if ((aL && bF && !bL) || (bL && aF && !aL)) {
      removed += 1;
      return false;
    }
    return true;
  });
  // removed already counted in filter; also edges removed before bridge
  removed += Math.max(0, before - project.edges.length - bridged);

  return { removed, bridged };
}

/**
 * Among children of parentId, find a chain "tail" (free outgoing) to append to.
 * Prefers bottom-most free-out sibling (Y then X).
 */
export function findChildChainTail(project, parentId, excludeId = null) {
  const parent = project.nodes.find(n => n.id === parentId);
  if (!parent || !Array.isArray(parent.children)) return null;
  const kids = parent.children.filter(
    id => id !== excludeId && project.nodes.some(n => n.id === id)
  );
  if (kids.length === 0) return null;

  const freeOut = kids.filter(
    id => !documentPathEdges(project).some(e => e.source === id)
  );
  if (freeOut.length === 0) return null;

  freeOut.sort((a, b) => {
    const na = project.nodes.find(n => n.id === a);
    const nb = project.nodes.find(n => n.id === b);
    if (!na || !nb) return 0;
    if (na.position.y !== nb.position.y) return nb.position.y - na.position.y;
    return nb.position.x - na.position.x;
  });
  return freeOut[0];
}

/**
 * Connect childId to the bottom of the sibling chain inside parentId.
 * No-op if child already has an incoming edge or is a Head.
 * @returns {boolean} true if an edge was created
 */
export function connectChildToChainTail(project, parentId, childId) {
  const child = project.nodes.find(n => n.id === childId);
  if (!child || isHeadNode(project, child)) return false;
  if (documentPathEdges(project).some(e => e.target === childId)) return false;

  const tail = findChildChainTail(project, parentId, childId);
  if (!tail) return false;
  return createEdge(project, tail, childId);
}

/** Check if connecting source→target would create a cycle */
function wouldCreateCycle(project, fromId, toId) {
  // BFS from toId: if we can reach fromId, the new edge closes a cycle
  const visited = new Set([toId]);
  const queue = [toId];

  while (queue.length > 0) {
    const current = queue.shift();
    for (const edge of documentPathEdges(project)) {
      if (edge.source !== current) continue;
      if (edge.target === fromId) return true;
      if (!visited.has(edge.target)) {
        visited.add(edge.target);
        queue.push(edge.target);
      }
    }
  }
  return false;
}

/** Incoming document path count (attach/link do not count). */
export function incomingCount(project, nodeId) {
  return documentPathEdges(project).filter(e => e.target === nodeId).length;
}

/** Outgoing document path count (attach/link do not count). */
export function outgoingCount(project, nodeId) {
  return documentPathEdges(project).filter(e => e.source === nodeId).length;
}

/** True when the node has no incoming document path (attach does not disqualify). */
export function isEligibleAsHead(project, nodeId) {
  return incomingCount(project, nodeId) === 0;
}
