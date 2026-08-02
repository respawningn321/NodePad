/**
 * Edge helpers + validation
 */

import { isHeadNode } from './node.js';

let _nextEdgeId = 1;

export function resetEdgeIdCounter(maxId = 0) {
  _nextEdgeId = maxId + 1;
}

export function nextEdgeId() {
  return 'e' + (_nextEdgeId++);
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
 */
export function getConnectError(project, sourceId, targetId) {
  if (sourceId === targetId) return 'Cannot connect a node to itself';

  const sourceNode = project.nodes.find(n => n.id === sourceId);
  const targetNode = project.nodes.find(n => n.id === targetId);
  if (!sourceNode || !targetNode) return 'Node not found';

  if (project.edges.some(e => e.source === sourceId && e.target === targetId)) {
    return 'Connection already exists';
  }

  // Source already has an outgoing edge? (one output max)
  if (project.edges.some(e => e.source === sourceId)) {
    return 'Source already has an outgoing connection';
  }

  // Target already has an incoming edge? (one input max)
  if (project.edges.some(e => e.target === targetId)) {
    return 'Target already has an incoming connection';
  }

  // Head nodes cannot be connection targets (no top handle)
  if (isHeadNode(project, targetNode)) {
    return 'Head cannot receive connections';
  }

  if (wouldCreateCycle(project, sourceId, targetId)) {
    return 'Connection would create a cycle';
  }

  return null;
}

/** Create a new edge with validation (source bottom → target top) */
export function createEdge(project, sourceId, targetId) {
  if (getConnectError(project, sourceId, targetId)) return false;

  project.edges.push({
    id: nextEdgeId(),
    source: sourceId,
    target: targetId
  });
  return true;
}

/** Delete an edge */
export function deleteEdge(project, edgeId) {
  project.edges = project.edges.filter(e => e.id !== edgeId);
}

/**
 * Insert a free node onto an existing edge: A→B becomes A→node→B.
 * Node must not already have input/output edges. Head cannot be inserted.
 * @returns {{ ok: boolean, reason?: string }}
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
    return { ok: false, reason: 'Head cannot be inserted mid-chain' };
  }

  if (project.edges.some(e => e.target === nodeId)) {
    return { ok: false, reason: 'Node already has an incoming connection' };
  }
  if (project.edges.some(e => e.source === nodeId)) {
    return { ok: false, reason: 'Node already has an outgoing connection' };
  }

  const sourceId = edge.source;
  const targetId = edge.target;

  // Remove A→B, then A→node and node→B (bypass normal create checks carefully)
  deleteEdge(project, edgeId);

  // After removing A→B: source has free out, target has free in, node is free
  project.edges.push({
    id: nextEdgeId(),
    source: sourceId,
    target: nodeId
  });
  project.edges.push({
    id: nextEdgeId(),
    source: nodeId,
    target: targetId
  });

  return { ok: true };
}

/** Check if connecting source→target would create a cycle */
function wouldCreateCycle(project, fromId, toId) {
  // BFS from toId: if we can reach fromId, the new edge closes a cycle
  const visited = new Set([toId]);
  const queue = [toId];

  while (queue.length > 0) {
    const current = queue.shift();
    for (const edge of project.edges) {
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

/** Get incoming edge count for a node */
export function incomingCount(project, nodeId) {
  return project.edges.filter(e => e.target === nodeId).length;
}

/** Get outgoing edge count for a node */
export function outgoingCount(project, nodeId) {
  return project.edges.filter(e => e.source === nodeId).length;
}

/** Check if node can be a Head (zero incoming edges) */
export function isEligibleAsHead(project, nodeId) {
  return incomingCount(project, nodeId) === 0;
}
