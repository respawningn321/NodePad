/**
 * Reachability + topological sort + code assembly
 *
 * Hierarchy: reachable containers expand into their children so nested
 * structure stays on the active path. Plain-text assembly indents by
 * container depth when applyIndentation is on (format-specific translators
 * refine this further in Phase 3).
 */

import { getHierarchyDepth, getChildIds } from './hierarchy.js';

/** Spaces per hierarchy level for plain-text indent */
const INDENT_UNIT = '  ';

/**
 * Nodes reachable from activeHeadId: edge BFS, then expand into *connected*
 * children of reachable containers.
 *
 * Orphan children (no edges to other siblings) stay inactive and out of Code
 * View — except a sole child, which is treated as the container's content.
 */
export function getReachableNodes(project) {
  const rootId = project.activeHeadId;
  if (!rootId) return new Set();

  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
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
    // Connected children of a reachable container join the active path
    const node = nodeMap.get(current);
    if (node && node.isContainer && Array.isArray(node.children)) {
      for (const cid of connectedChildrenOf(project, node, nodeMap)) {
        if (!reachable.has(cid)) {
          reachable.add(cid);
          queue.push(cid);
        }
      }
    }
  }

  return reachable;
}

/**
 * Children of a container that participate in the active path:
 * - Sole child → always included (even with no edges)
 * - Multiple children → only those linked by sibling edges (orphans excluded)
 */
function connectedChildrenOf(project, container, nodeMap) {
  const kids = (container.children || []).filter(id => nodeMap.has(id));
  if (kids.length === 0) return [];
  if (kids.length === 1) return kids;

  const kidSet = new Set(kids);
  const linked = new Set();
  for (const edge of project.edges) {
    if (kidSet.has(edge.source) && kidSet.has(edge.target)) {
      linked.add(edge.source);
      linked.add(edge.target);
    }
  }
  return kids.filter(id => linked.has(id));
}

/**
 * Indent depth for a node under containers with applyIndentation (for 3.1+).
 * Counts only ancestors that are containers with applyIndentation !== false.
 */
export function getNodeIndentDepth(project, nodeId) {
  return getHierarchyDepth(project, nodeId);
}

/** Topological sort with spatial tie-breaker (Y then X) among a node id set */
export function topologicalSort(project, reachable) {
  if (reachable.size === 0) return [];

  const adj = new Map();
  const inDegree = new Map();
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  const set =
    reachable instanceof Set ? reachable : new Set(reachable);

  for (const id of set) {
    adj.set(id, []);
    inDegree.set(id, 0);
  }

  for (const edge of project.edges) {
    if (set.has(edge.source) && set.has(edge.target)) {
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

  // Any remaining (cycles / disconnected) — spatial append
  if (result.length < set.size) {
    const have = new Set(result);
    const rest = [...set].filter(id => !have.has(id));
    rest.sort((a, b) => {
      const nodeA = nodeMap.get(a);
      const nodeB = nodeMap.get(b);
      if (!nodeA || !nodeB) return 0;
      if (nodeA.position.y !== nodeB.position.y) {
        return nodeA.position.y - nodeB.position.y;
      }
      return nodeA.position.x - nodeB.position.x;
    });
    result.push(...rest);
  }

  return result;
}

/**
 * Hierarchy-aware assembly order: walk edges from the active Head; when a
 * container is visited, emit it then its children (sibling topo / spatial)
 * before following the parent's outgoing external edge.
 */
export function orderNodesForAssembly(project, reachable) {
  if (!reachable || reachable.size === 0) return [];

  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  const out = [];
  const visited = new Set();

  function orderSiblings(parentId) {
    const kids = getChildIds(project, parentId).filter(id => reachable.has(id));
    if (kids.length === 0) return [];
    return topologicalSort(project, new Set(kids));
  }

  function visit(id) {
    if (!reachable.has(id) || visited.has(id)) return;
    visited.add(id);
    const node = nodeMap.get(id);
    if (!node) return;

    // Head is config only — never assembled, but still expands children / edges
    const isHead = !!(node.isHead || id === project.activeHeadId);
    if (!isHead) out.push(id);

    if (node.isContainer) {
      for (const cid of orderSiblings(id)) {
        visit(cid);
      }
    }

    // Follow outgoing edges (external chain / sibling chain)
    for (const edge of project.edges) {
      if (edge.source === id && reachable.has(edge.target)) {
        visit(edge.target);
      }
    }
  }

  if (project.activeHeadId && reachable.has(project.activeHeadId)) {
    visit(project.activeHeadId);
  }

  // Reachable nodes not yet visited (e.g. disconnected subtrees)
  const remaining = topologicalSort(project, reachable).filter(
    id => !visited.has(id)
  );
  for (const id of remaining) visit(id);

  return out;
}

/**
 * Prefix each non-empty line with `depth` indent units.
 * Empty lines stay empty so double-spacing still reads cleanly.
 */
export function indentText(text, depth) {
  if (!depth || depth < 1) return text ?? '';
  const prefix = INDENT_UNIT.repeat(depth);
  const src = text ?? '';
  if (!src) return src;
  return src
    .split('\n')
    .map(line => (line.length > 0 ? prefix + line : line))
    .join('\n');
}

/** Assemble code from the reachable path (excludes Head nodes from output) */
export function assemble(project) {
  const reachable = getReachableNodes(project);
  if (reachable.size === 0) return '';

  const order = orderNodesForAssembly(project, reachable);
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  const parts = [];

  for (const id of order) {
    const node = nodeMap.get(id);
    // Head nodes are pure config — never contribute title/body to Code View
    if (!node || node.isHead || id === project.activeHeadId) continue;

    const depth = getNodeIndentDepth(project, id);

    if (project.showTitlesInCodeView && node.title) {
      parts.push(indentText(`// ${node.title}`, depth));
    }

    parts.push(indentText(node.content || '', depth));
  }

  // Spacing between nodes: single = one newline, double = blank line
  const joiner = project.codeSpacing === 'single' ? '\n' : '\n\n';
  return parts.join(joiner);
}
