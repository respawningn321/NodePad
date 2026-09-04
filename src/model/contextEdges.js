/**
 * Context-layer graph — Attach, Link, nested-Plan promote, detach-on-delete.
 *
 * Document path stays in edge.js. layers.js classifies (document vs context,
 * path vs attach vs link); this module owns the Context-layer rewrite.
 */

import { nextEdgeId } from './edge.js';
import {
  LAYER_CONTEXT,
  ROLE_ATTACH,
  ROLE_LINK,
  isDocumentLayerNode,
  isContextLayerNode,
  isContextAttachEdge,
  isContextLinkEdge
} from './layers.js';

function nodeFrom(project, nodeOrId) {
  if (!project || nodeOrId == null) return null;
  if (typeof nodeOrId === 'string') {
    return project.nodes.find(n => n.id === nodeOrId) || null;
  }
  return nodeOrId;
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

function emptyPromoteStats() {
  return { attachMoved: 0, linkMoved: 0, linkDropped: 0 };
}

/**
 * True when this node may expose Attach ports (also used to start a Link).
 * Nested Plans have none. Loose Plans, Plan containers, and document nodes do.
 * Visibility of the Plans layer is a view concern, not eligibility.
 */
export function canExposeAttachPort(project, nodeOrId) {
  const node = nodeFrom(project, nodeOrId);
  if (!node) return false;
  if (isContextLayerNode(node) && node.parentId) return false;
  return isContextLayerNode(node) || isDocumentLayerNode(node);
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
