/**
 * Shared assembly pipeline
 *
 * 1. Reachability from active Head (document-path BFS + connected document children)
 * 2. Hierarchy-aware order (topo-sort + Y-then-X within sibling groups)
 * 3. Structure DTO + dispatch by active Head documentType to a translator
 *
 * Document structure (flags, Dual-path helpers, assembly DTO, controls) lives in
 * documentStructure.js. This module owns Active path walk and emission orchestration.
 *
 * Translators never re-parse or mutate free-form node content.
 * Head content is never included in output (pure config root).
 */

import { getChildIds, getNode } from './hierarchy.js';
import { isDocumentLayerNode, isDocumentPathEdge } from './layers.js';
import { isFlowPathEdge } from './edge.js';
import { translatePlain } from './translators/plain.js';
import { translateJson } from './translators/json.js';
import { translateYaml } from './translators/yaml.js';
import { translateMarkdown } from './translators/markdown.js';
import { translateCode } from './translators/code.js';
import {
  DEFAULT_INDENT_SIZE,
  normalizeDocumentType,
  resolveHeadAssemblySettings,
  ensureHeadSettings,
  residualHeadControls,
  buildAssemblyItems,
  buildAssemblyTree,
  getNodeIndentDepth
} from './documentStructure.js';

// Re-export indent helpers for callers that already import from assembler
export { indentText, firstLineIndent } from './translators/plain.js';

// Re-export structure seam for callers that imported these from assembler
export {
  DEFAULT_INDENT_SIZE,
  normalizeDocumentType,
  resolveHeadAssemblySettings,
  ensureHeadSettings,
  residualHeadControls,
  buildAssemblyItems,
  buildAssemblyTree,
  getNodeIndentDepth
};

/**
 * Nodes reachable from activeHeadId: document-path BFS, then expand into
 * document-layer children of reachable containers (Dual-path nest path +
 * optional sibling chains). Context nodes and attach/link edges are ignored.
 *
 * Multi-child expansion: when sibling edges exist, follow the directed chain
 * from the free-in entry so a mid-chain cut drops the downstream fragment
 * (ticket 4.11). When no sibling edges exist, all nested children participate
 * in spatial order (Dual-path container path ≡ leaf multi-line path).
 *
 * Uses an adjacency list so the walk is O(V+E), not O(V·E) (ticket 4.6).
 */
export function getReachableNodes(project) {
  const rootId = project.activeHeadId;
  if (!rootId) return new Set();

  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  const root = nodeMap.get(rootId);
  if (!isDocumentLayerNode(root)) return new Set();
  // Outgoing document path edges by source id (context attach/link never join)
  const out = new Map();
  for (const edge of project.edges) {
    if (!isDocumentPathEdge(edge)) continue;
    const target = nodeMap.get(edge.target);
    if (!isDocumentLayerNode(target)) continue;
    let list = out.get(edge.source);
    if (!list) {
      list = [];
      out.set(edge.source, list);
    }
    list.push(edge.target);
  }

  const reachable = new Set([rootId]);
  const queue = [rootId];

  while (queue.length > 0) {
    const current = queue.shift();
    const targets = out.get(current);
    if (targets) {
      for (const target of targets) {
        if (!reachable.has(target)) {
          reachable.add(target);
          queue.push(target);
        }
      }
    }
    // Connected children of a reachable container join the active path
    const node = nodeMap.get(current);
    if (node && node.isContainer && Array.isArray(node.children)) {
      for (const cid of connectedChildrenOf(node, nodeMap, out)) {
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
 * - Multiple children with sibling edges → directed chain from the spatial-first
 *   free-in entry. After a mid-chain cut, only the upstream fragment remains
 *   (ticket 4.11); the downstream free-in fragment does not rejoin.
 * - Multiple children with no sibling edges → all children in spatial order
 *   (Dual-path: nest hierarchy alone is enough for container list/object paths).
 *
 * @param {object} container
 * @param {Map<string, object>} nodeMap
 * @param {Map<string, string[]>} outAdj outgoing adjacency (source → targets)
 */
function connectedChildrenOf(container, nodeMap, outAdj) {
  const kids = (container.children || []).filter(id =>
    isDocumentLayerNode(nodeMap.get(id))
  );
  if (kids.length === 0) return [];
  if (kids.length === 1) return kids;

  const kidSet = new Set(kids);

  // Sibling incoming set + whether any sibling edge exists
  const hasIn = new Set();
  let anySiblingEdge = false;
  for (const id of kids) {
    const targets = outAdj.get(id);
    if (!targets) continue;
    for (const t of targets) {
      if (!kidSet.has(t)) continue;
      anySiblingEdge = true;
      hasIn.add(t);
    }
  }

  // No sibling chain: Dual-path uses hierarchy + spatial document order
  if (!anySiblingEdge) {
    return kids.slice().sort((a, b) => {
      const na = nodeMap.get(a);
      const nb = nodeMap.get(b);
      if (!na || !nb) return 0;
      if (na.position.y !== nb.position.y) return na.position.y - nb.position.y;
      return na.position.x - nb.position.x;
    });
  }

  // Free-in entries: no incoming edge from another sibling
  const freeIn = kids.filter(id => !hasIn.has(id));
  freeIn.sort((a, b) => {
    const na = nodeMap.get(a);
    const nb = nodeMap.get(b);
    if (!na || !nb) return 0;
    if (na.position.y !== nb.position.y) return na.position.y - nb.position.y;
    return na.position.x - nb.position.x;
  });

  // Cycle among all kids (every sibling has an in) — keep edge-involved set
  if (freeIn.length === 0) {
    return kids.filter(id => {
      if (hasIn.has(id)) return true;
      const targets = outAdj.get(id);
      return !!(targets && targets.some(t => kidSet.has(t)));
    });
  }

  // Document-order chain entry: spatial-first free-in, then directed out-walk.
  // Downstream free-ins created by a cut are not additional entries (4.11).
  const primary = freeIn[0];
  const linked = new Set([primary]);
  const queue = [primary];
  while (queue.length > 0) {
    const cur = queue.shift();
    const targets = outAdj.get(cur);
    if (!targets) continue;
    for (const t of targets) {
      if (!kidSet.has(t) || linked.has(t)) continue;
      linked.add(t);
      queue.push(t);
    }
  }

  return kids.filter(id => linked.has(id));
}

/**
 * True when a canvas node should use the dimmed (inactive) style.
 * Active-path nodes are never dimmed. Heads are never dimmed (stay findable)
 * even when not on the active path. Orphans and other off-path non-Heads are dimmed.
 *
 * @param {object} node
 * @param {Set<string>} reachable from getReachableNodes
 * @returns {boolean}
 */
export function isNodeInactiveStyle(node, reachable) {
  if (!node) return false;
  if (reachable && reachable.has(node.id)) return false;
  if (node.isHead) return false;
  return true;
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
    if (!isDocumentPathEdge(edge)) continue;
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
 * Heads are visited for expansion but never included in the returned list.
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
    if (!isHead && isDocumentLayerNode(node)) out.push(id);

    if (node.isContainer) {
      for (const cid of orderSiblings(id)) {
        visit(cid);
      }
    }

    // Vertical outgoing to completion, then left-to-right Flow (Decisions §7)
    const outgoing = [];
    for (const edge of project.edges) {
      if (!isDocumentPathEdge(edge)) continue;
      if (edge.source === id && reachable.has(edge.target)) {
        outgoing.push(edge);
      }
    }
    outgoing.sort((a, b) => {
      const aFlow = isFlowPathEdge(a) ? 1 : 0;
      const bFlow = isFlowPathEdge(b) ? 1 : 0;
      if (aFlow !== bFlow) return aFlow - bFlow;
      if (!aFlow) return 0;
      const na = nodeMap.get(a.target);
      const nb = nodeMap.get(b.target);
      if (!na || !nb) return 0;
      if (na.position.x !== nb.position.x) return na.position.x - nb.position.x;
      return (na.position.y || 0) - (nb.position.y || 0);
    });
    for (const edge of outgoing) {
      visit(edge.target);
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
 * 1-based assembly index for a node in an order list, or null if absent.
 * @param {string[]} order
 * @param {string} nodeId
 * @returns {number|null}
 */
export function assemblyIndexFor(order, nodeId) {
  if (!order || !nodeId) return null;
  const i = order.indexOf(nodeId);
  return i >= 0 ? i + 1 : null;
}

/**
 * Assemble Document View output for the active Head.
 * Dispatches by documentType:
 * - plain (3.1 + 3.6)
 * - json (3.2)
 * - yaml (3.3)
 * - markdown (3.4)
 * - code (0.2.4)
 *
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts] optional precomputed reachability (4.6)
 */
export function assemble(project, opts = {}) {
  const reachable = opts.reachable || getReachableNodes(project);
  if (reachable.size === 0) return '';

  const order = orderNodesForAssembly(project, reachable);
  if (order.length === 0) return '';

  const headId = opts.headId || project.activeHeadId;
  const head = headId ? getNode(project, headId) : null;
  const docType = normalizeDocumentType(head?.documentType);
  const headSettings = resolveHeadAssemblySettings(project, head);

  const plainOptions = {
    spacing: headSettings.codeSpacing,
    indentSize: headSettings.indentSize,
    // 3.6: first-line indent only when Head opts in (Plain only)
    plainIndentHelp: headSettings.plainIndentHelp
  };

  const jsonOptions = {
    indentSize: headSettings.indentSize,
    layout: headSettings.jsonLayout
  };

  const yamlOptions = {
    indentSize: headSettings.indentSize
  };

  switch (docType) {
    case 'plain': {
      const items = buildAssemblyItems(project, order);
      if (items.length === 0) return '';
      return translatePlain(items, plainOptions);
    }

    case 'json': {
      const tree = buildAssemblyTree(project, order);
      if (tree.length === 0) return '';
      return translateJson(tree, jsonOptions);
    }

    case 'yaml': {
      const tree = buildAssemblyTree(project, order);
      if (tree.length === 0) return '';
      return translateYaml(tree, yamlOptions);
    }

    case 'markdown': {
      // Forest: list containers consume children; leaf ul/ol stay simple mode
      const tree = buildAssemblyTree(project, order);
      if (tree.length === 0) return '';
      return translateMarkdown(tree);
    }

    case 'code': {
      const items = buildAssemblyItems(project, order);
      if (items.length === 0) return '';
      return translateCode(items, {
        language: headSettings.codeLanguage,
        spacing: headSettings.codeSpacing
      });
    }

    default: {
      const items = buildAssemblyItems(project, order);
      if (items.length === 0) return '';
      return translatePlain(items, plainOptions);
    }
  }
}
