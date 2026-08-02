/**
 * Reachability + topological sort + code assembly
 */

/** Get all nodes reachable from activeHeadId (BFS following source→target) */
export function getReachableNodes(project) {
  const rootId = project.activeHeadId;
  if (!rootId) return new Set();

  const reachable = new Set([rootId]);
  const queue = [rootId];

  while (queue.length > 0) {
    const current = queue.shift();
    for (const edge of project.edges) {
      if (edge.source === current && !reachable.has(edge.target)) {
        reachable.add(edge.target);
        queue.push(edge.target);
      }
    }
  }

  return reachable;
}

/** Topological sort with spatial tie-breaker (Y then X) */
export function topologicalSort(project, reachable) {
  if (reachable.size === 0) return [];

  const adj = new Map();
  const inDegree = new Map();
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));

  for (const id of reachable) {
    adj.set(id, []);
    inDegree.set(id, 0);
  }

  for (const edge of project.edges) {
    if (reachable.has(edge.source) && reachable.has(edge.target)) {
      adj.get(edge.source).push(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
    }
  }

  const result = [];
  let candidates = [];

  for (const [id, deg] of inDegree) {
    if (deg === 0) candidates.push(id);
  }

  while (candidates.length > 0) {
    candidates.sort((a, b) => {
      const nodeA = nodeMap.get(a);
      const nodeB = nodeMap.get(b);
      if (!nodeA || !nodeB) return 0;
      if (nodeA.position.y !== nodeB.position.y) {
        return nodeA.position.y - nodeB.position.y;
      }
      return nodeA.position.x - nodeB.position.x;
    });

    const current = candidates.shift();
    result.push(current);

    for (const target of adj.get(current) || []) {
      const next = inDegree.get(target) - 1;
      inDegree.set(target, next);
      if (next === 0) candidates.push(target);
    }
  }

  return result;
}

/** Assemble code from the reachable path (excludes Head nodes from output) */
export function assemble(project) {
  const reachable = getReachableNodes(project);
  if (reachable.size === 0) return '';

  const order = topologicalSort(project, reachable);
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  const parts = [];

  for (const id of order) {
    const node = nodeMap.get(id);
    // Head nodes are pure config — never contribute title/body to Code View
    if (!node || node.isHead || id === project.activeHeadId) continue;

    if (project.showTitlesInCodeView && node.title) {
      parts.push(`// ${node.title}`);
    }

    parts.push(node.content || '');
  }

  // Spacing between nodes: single = one newline, double = blank line
  const joiner = project.codeSpacing === 'single' ? '\n' : '\n\n';
  return parts.join(joiner);
}
