/**
 * Edge helpers + validation
 */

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

/** Create a new edge with validation (source bottom → target top) */
export function createEdge(project, sourceId, targetId) {
  if (sourceId === targetId) return false;

  const sourceNode = project.nodes.find(n => n.id === sourceId);
  const targetNode = project.nodes.find(n => n.id === targetId);
  if (!sourceNode || !targetNode) return false;

  // Target already has an incoming edge?
  if (project.edges.some(e => e.target === targetId)) return false;

  // HEAD cannot be a connection target (no top handle)
  if (project.headId === targetId) return false;

  if (wouldCreateCycle(project, sourceId, targetId)) return false;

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

/** Check if node can be HEAD (zero incoming edges) */
export function isEligibleAsHead(project, nodeId) {
  return incomingCount(project, nodeId) === 0;
}
