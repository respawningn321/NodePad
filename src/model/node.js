/**
 * Node helpers
 */

import { prepareNodeDeletion, isHiddenByCollapse } from './hierarchy.js';
import {
  DEFAULT_TITLE_TYPE,
  DEFAULT_CONTENT_TYPE,
  DEFAULT_CONTAINER_TYPE,
  normalizeTitleType,
  normalizeContentType,
  normalizeContainerType
} from './documentStructure.js';
import {
  LAYER_DOCUMENT,
  LAYER_CONTEXT,
  normalizeNodeLayer,
  isDocumentLayerNode,
  isContextLayerNode,
  isDocumentPathEdge,
  isHiddenByContextLayer,
  edgeVisualKind
} from './layers.js';

let _nextId = 1;

export function resetIdCounter(maxId = 0) {
  _nextId = maxId + 1;
}

export function nextId() {
  return 'n' + (_nextId++);
}

/** Sync id counter after loading a project so new ids never collide */
export function syncIdCounterFromProject(project) {
  let max = 0;
  for (const node of project.nodes) {
    const m = /^n(\d+)$/.exec(node.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  resetIdCounter(max);
}

/**
 * True if this node is a Head (isHead flag or is the active assembly root).
 * Heads are pure config: no top handle, never assembled into Document View.
 */
export function isHeadNode(project, nodeOrId) {
  if (!project || nodeOrId == null) return false;
  const node =
    typeof nodeOrId === 'string'
      ? project.nodes.find(n => n.id === nodeOrId)
      : nodeOrId;
  if (!node) return false;
  return !!(node.isHead || project.activeHeadId === node.id);
}

/** A Head that is also a Container — sealed document path (File container). */
export function isFileContainer(node) {
  return !!(node && node.isHead && node.isContainer);
}

/**
 * Context-layer Container. Not a Head, File, or Group.
 * Children are Plan Nodes only.
 */
export function isPlanContainer(node) {
  return !!(node && node.isContainer && !node.isHead && isContextLayerNode(node));
}

/** Document-layer regular Container created by Group. Not a Head or File. */
export function isGroupContainer(node) {
  return !!(
    node &&
    node.isContainer &&
    !node.isHead &&
    isDocumentLayerNode(node)
  );
}

/**
 * Nearest File container on the parent chain (includes the node itself).
 * @returns {string|null}
 */
export function enclosingFileId(project, nodeId) {
  if (!project || !nodeId) return null;
  let cur = project.nodes.find(n => n.id === nodeId);
  const guard = new Set();
  while (cur) {
    if (isFileContainer(cur)) return cur.id;
    if (!cur.parentId || guard.has(cur.id)) break;
    guard.add(cur.id);
    cur = project.nodes.find(n => n.id === cur.parentId);
  }
  return null;
}

/**
 * Create a Head node (pure config root). Does not auto-activate unless
 * `makeActive` is true (or there is no active Head yet).
 * Temporary multi-Head create path until UI lands in 1.2b.
 */
export function createHeadNode(project, x, y, title = '', makeActive = true) {
  const node = createNode(project, x, y, title, '');
  node.isHead = true;
  node.documentType = node.documentType || 'plain';
  if (makeActive || !project.activeHeadId) {
    project.activeHeadId = node.id;
  }
  return node;
}

/** Create a new node at position */
export function createNode(project, x, y, title = '', content = '') {
  const node = {
    id: nextId(),
    title,
    content,
    // Markdown structure (independent; used when active Head is Markdown)
    titleType: DEFAULT_TITLE_TYPE,
    contentType: DEFAULT_CONTENT_TYPE,
    containerType: DEFAULT_CONTAINER_TYPE,
    position: { x, y },
    width: 320,
    height: 160,
    collapsed: false,
    isHead: false,
    documentType: 'plain',
    isContainer: false,
    parentId: null,
    children: [],
    applyIndentation: true,
    manualSize: false,
    expandPushes: null,
    settings: {},
    layer: LAYER_DOCUMENT
  };

  project.nodes.push(node);
  return node;
}

/**
 * Create a Plan Node on the Context layer.
 * Creating a Plan turns Plans visibility on so the new node is not locked off.
 */
export function createPlanNode(project, x, y, title = '', content = '') {
  const node = createNode(project, x, y, title, content);
  node.layer = LAYER_CONTEXT;
  project.contextLayerVisible = true;
  return node;
}

/** Hidden by a collapsed ancestor or by the Show plans toggle. */
export function isHiddenOnCanvas(project, nodeOrId) {
  const id = typeof nodeOrId === 'string' ? nodeOrId : nodeOrId?.id;
  if (!project || !id) return false;
  if (isHiddenByCollapse(project, id)) return true;
  return isHiddenByContextLayer(project, nodeOrId);
}

/**
 * Whether a canvas edge should paint.
 * Attach/link hide with the Plans layer; any edge whose endpoint is
 * hidden on the canvas (collapsed descendant, hidden Plan) is omitted.
 * Attach to a collapsed node itself stays — that node is not hidden.
 */
export function isEdgeDrawnOnCanvas(project, edge) {
  if (!project || !edge) return false;
  if (edgeVisualKind(project, edge) === 'hidden') return false;
  if (
    isHiddenOnCanvas(project, edge.source) ||
    isHiddenOnCanvas(project, edge.target)
  ) {
    return false;
  }
  return true;
}

/** Move a node */
export function moveNode(project, nodeId, x, y) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (node) {
    node.position.x = x;
    node.position.y = y;
  }
}

/** Set node collapsed state */
export function toggleCollapse(project, nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (node) {
    node.collapsed = !node.collapsed;
  }
}

/** Find a node with zero incoming edges that could become a Head */
export function findEligibleHead(project) {
  for (const node of project.nodes) {
    const hasIncoming = project.edges.some(
      e => e.target === node.id && isDocumentPathEdge(e)
    );
    if (!hasIncoming) return node.id;
  }
  return null;
}

/** Delete a node and its edges. Hierarchy: children lift to grandparent. */
export function deleteNode(project, nodeId) {
  prepareNodeDeletion(project, nodeId);

  project.nodes = project.nodes.filter(n => n.id !== nodeId);
  project.edges = project.edges.filter(e => e.source !== nodeId && e.target !== nodeId);
  if (project.activeHeadId === nodeId) {
    // Prefer another existing Head as the new active root; otherwise null
    const otherHead = project.nodes.find(n => n.isHead);
    project.activeHeadId = otherHead ? otherHead.id : null;
  }
}

/** Duplicate a node (offset position, no edges/children copied). Copies are never Heads. */
export function duplicateNode(project, nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const newNode = {
    id: nextId(),
    title: node.title,
    content: node.content,
    titleType: normalizeTitleType(node.titleType),
    contentType: normalizeContentType(node.contentType),
    containerType: normalizeContainerType(node.containerType),
    position: { x: node.position.x + 40, y: node.position.y + 40 },
    width: node.width,
    height: node.height,
    collapsed: false,
    isHead: false,
    documentType: 'plain',
    // Preserve container capability; children stay with the original
    isContainer: !!node.isContainer,
    parentId: null,
    children: [],
    applyIndentation: node.applyIndentation !== false,
    expandPushes: null,
    settings: {},
    layer: normalizeNodeLayer(node.layer)
  };
  project.nodes.push(newNode);
  return newNode;
}

/** Update measured rendered height (for edge routing) */
export function setNodeHeight(project, nodeId, height) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (node) node.height = height;
}
