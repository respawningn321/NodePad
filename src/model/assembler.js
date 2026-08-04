/**
 * Shared assembly pipeline
 *
 * 1. Reachability from active Head (edge BFS + connected container children)
 * 2. Hierarchy-aware order (topo-sort + Y-then-X within sibling groups)
 * 3. Dispatch by active Head documentType to a translator
 *
 * Translators never re-parse or mutate free-form node content.
 * Head content is never included in output (pure config root).
 */

import { getHierarchyDepth, getChildIds, getNode } from './hierarchy.js';
import { translatePlain } from './translators/plain.js';
import { translateJson } from './translators/json.js';
import { translateYaml } from './translators/yaml.js';
import {
  translateMarkdown,
  normalizeTitleType,
  normalizeContentType,
  normalizeContainerType
} from './translators/markdown.js';

// Re-export indent helpers for callers that already import from assembler
export { indentText, firstLineIndent } from './translators/plain.js';

/** Default spaces per hierarchy level when Head has no indentSize */
export const DEFAULT_INDENT_SIZE = 2;

/**
 * Nodes reachable from activeHeadId: edge BFS, then expand into *connected*
 * children of reachable containers.
 *
 * Orphan children (no edges to other siblings) stay inactive and out of Code
 * View — except a sole child, which is treated as the container's content.
 *
 * Multi-child expansion follows the sibling chain from its free-in entry
 * (no incoming sibling edge), directed along outgoing edges only. Cutting a
 * mid-chain edge therefore drops the downstream fragment from the active path
 * (ticket 4.11) instead of keeping any undirected linked component.
 *
 * Uses an adjacency list so the walk is O(V+E), not O(V·E) (ticket 4.6).
 */
export function getReachableNodes(project) {
  const rootId = project.activeHeadId;
  if (!rootId) return new Set();

  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  // Outgoing edges by source id
  const out = new Map();
  for (const edge of project.edges) {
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
 * - Multiple children → directed sibling chain from the spatial-first free-in
 *   entry (no incoming sibling edge). Unlinked multi-children stay out (4.2).
 *   After a mid-chain cut, only the upstream fragment from the free-in entry
 *   remains; the downstream free-in fragment does not rejoin (4.11).
 *
 * @param {object} container
 * @param {Map<string, object>} nodeMap
 * @param {Map<string, string[]>} outAdj outgoing adjacency (source → targets)
 */
function connectedChildrenOf(container, nodeMap, outAdj) {
  const kids = (container.children || []).filter(id => nodeMap.has(id));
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

  // Multi-child with no sibling edges → all orphans (4.2)
  if (!anySiblingEdge) return [];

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
 * Indent depth for a node under containers with applyIndentation.
 * Counts only ancestors that are containers with applyIndentation !== false.
 * No artificial depth limit (ticket 4.2) — walks the parent chain fully.
 */
export function getNodeIndentDepth(project, nodeId) {
  return getHierarchyDepth(project, nodeId);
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
 * Normalize Head documentType for dispatch.
 * @returns {'plain'|'json'|'yaml'|'markdown'}
 */
export function normalizeDocumentType(documentType) {
  const t = (documentType || 'plain').toString().toLowerCase().trim();
  if (t === 'text' || t === 'plain' || t === 'plaintext') return 'plain';
  if (t === 'json') return 'json';
  if (t === 'yaml' || t === 'yml') return 'yaml';
  if (t === 'markdown' || t === 'md') return 'markdown';
  return 'plain';
}

/**
 * Residual Head-level controls relevant to a document type (ticket 3.5).
 * High-frequency structure (JSON object/array, YAML mapping/sequence,
 * Markdown title/content/container types) lives on always-visible node
 * selectors — never returned here. Use this to filter gear / menus so
 * only type-relevant residual settings appear.
 *
 * @param {unknown} documentType
 * @returns {{
 *   spacing: boolean,
 *   plainIndentHelp: boolean,
 *   indentSize: boolean,
 *   jsonLayout: boolean,
 *   structureOnNodesOnly: boolean
 * }}
 */
export function residualHeadControls(documentType) {
  const t = normalizeDocumentType(documentType);
  if (t === 'json') {
    return {
      spacing: false,
      plainIndentHelp: false,
      indentSize: true,
      jsonLayout: true,
      structureOnNodesOnly: false
    };
  }
  if (t === 'yaml') {
    return {
      spacing: false,
      plainIndentHelp: false,
      indentSize: true,
      jsonLayout: false,
      structureOnNodesOnly: false
    };
  }
  if (t === 'markdown') {
    return {
      spacing: false,
      plainIndentHelp: false,
      indentSize: false,
      jsonLayout: false,
      structureOnNodesOnly: true
    };
  }
  // plain (default)
  return {
    spacing: true,
    plainIndentHelp: true,
    indentSize: true,
    jsonLayout: false,
    structureOnNodesOnly: false
  };
}

/**
 * Resolve plain-structure settings for a Head.
 * Prefers Head.settings; migrates project.codeSpacing as fallback.
 *
 * plainIndentHelp (3.6): opt-in first-line indent for Plain Text only.
 * Default false — hierarchy depth alone never applies assembler indent.
 *
 * @returns {{
 *   codeSpacing: 'single'|'double',
 *   indentSize: number,
 *   plainIndentHelp: boolean,
 *   jsonLayout: 'pretty'|'compact'
 * }}
 */
export function resolveHeadAssemblySettings(project, headNode = null) {
  const head =
    headNode ||
    (project.activeHeadId ? getNode(project, project.activeHeadId) : null);
  const settings =
    head && head.settings && typeof head.settings === 'object'
      ? head.settings
      : {};

  let codeSpacing = settings.codeSpacing;
  if (codeSpacing !== 'single' && codeSpacing !== 'double') {
    // Migrate legacy project-level spacing
    codeSpacing = project.codeSpacing === 'single' ? 'single' : 'double';
  }

  let indentSize = settings.indentSize;
  if (!Number.isFinite(indentSize) || indentSize < 0) {
    indentSize = DEFAULT_INDENT_SIZE;
  } else {
    indentSize = Math.floor(indentSize);
  }

  // Explicit true only — missing / false / other → off (opt-in)
  const plainIndentHelp = settings.plainIndentHelp === true;

  // JSON layout (Head-global): pretty (default) | compact
  const jsonLayout =
    String(settings.jsonLayout || '').toLowerCase() === 'compact'
      ? 'compact'
      : 'pretty';

  return { codeSpacing, indentSize, plainIndentHelp, jsonLayout };
}

/**
 * Ensure a Head node has a settings object (in-place).
 */
export function ensureHeadSettings(headNode) {
  if (!headNode) return null;
  if (!headNode.settings || typeof headNode.settings !== 'object') {
    headNode.settings = {};
  }
  return headNode.settings;
}

/**
 * Build ordered assembly items (non-Head) with indent depths.
 * Shared flat input shape for plain (and simple) translators.
 */
export function buildAssemblyItems(project, orderedIds) {
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  const items = [];

  for (const id of orderedIds) {
    const node = nodeMap.get(id);
    // Defensive: Heads never contribute content
    if (!node || node.isHead || id === project.activeHeadId) continue;

    const settings =
      node.settings && typeof node.settings === 'object' ? node.settings : {};

    items.push({
      id,
      title: node.title || '',
      content: node.content || '',
      isContainer: !!node.isContainer,
      indentDepth: getNodeIndentDepth(project, id),
      jsonIsArray: settings.jsonIsArray === true,
      yamlIsSequence: settings.yamlIsSequence === true,
      // Markdown (independent fields on the node)
      titleType: normalizeTitleType(node.titleType),
      contentType: normalizeContentType(node.contentType),
      containerType: normalizeContainerType(node.containerType),
      parentId: node.parentId || null
    });
  }

  return items;
}

/**
 * Build a forest of assembly nodes for structured translators (JSON / YAML).
 * Children follow assembly order; only nodes present in orderedIds are included.
 *
 * @returns {Array<object>} root items (parent not in the ordered set / no parent)
 */
export function buildAssemblyTree(project, orderedIds) {
  const flat = buildAssemblyItems(project, orderedIds);
  const byId = new Map();
  for (const item of flat) {
    byId.set(item.id, { ...item, children: [] });
  }

  const roots = [];
  for (const item of flat) {
    const node = byId.get(item.id);
    const parentId = item.parentId;
    if (parentId && byId.has(parentId)) {
      byId.get(parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

/**
 * Assemble Document View output for the active Head.
 * Dispatches by documentType:
 * - plain (3.1 + 3.6)
 * - json (3.2)
 * - yaml (3.3)
 * - markdown (3.4)
 *
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts] optional precomputed reachability (4.6)
 */
export function assemble(project, opts = {}) {
  const reachable = opts.reachable || getReachableNodes(project);
  if (reachable.size === 0) return '';

  const order = orderNodesForAssembly(project, reachable);
  if (order.length === 0) return '';

  const head = project.activeHeadId
    ? getNode(project, project.activeHeadId)
    : null;
  const docType = normalizeDocumentType(head?.documentType);
  const headSettings = resolveHeadAssemblySettings(project, head);

  const plainOptions = {
    showTitles: !!project.showTitlesInCodeView,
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

    default: {
      const items = buildAssemblyItems(project, order);
      if (items.length === 0) return '';
      return translatePlain(items, plainOptions);
    }
  }
}
