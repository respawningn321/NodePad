/**
 * Document vs Context layer classification and defaults.
 *
 * Missing fields load as document / path / contextLayerVisible false.
 * Unknown future layer or role values are kept but treated as non-document
 * so they stay out of Active path and Document View.
 */

export const LAYER_DOCUMENT = 'document';
export const LAYER_CONTEXT = 'context';
export const ROLE_PATH = 'path';
export const ROLE_ATTACH = 'attach';
export const ROLE_LINK = 'link';

/**
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeNodeLayer(value) {
  if (value == null || value === '') return LAYER_DOCUMENT;
  const t = String(value).toLowerCase().trim();
  return t || LAYER_DOCUMENT;
}

/** Same defaulting as node layer (missing → document). */
export function normalizeEdgeLayer(value) {
  return normalizeNodeLayer(value);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeEdgeRole(value) {
  if (value == null || value === '') return ROLE_PATH;
  const t = String(value).toLowerCase().trim();
  return t || ROLE_PATH;
}

/** True when the node participates in Document View (missing layer = document). */
export function isDocumentLayerNode(node) {
  if (!node) return false;
  return normalizeNodeLayer(node.layer) === LAYER_DOCUMENT;
}

/** True when the node is a Plan (context layer). */
export function isContextLayerNode(node) {
  if (!node) return false;
  return normalizeNodeLayer(node.layer) === LAYER_CONTEXT;
}

/** Persisted Show plans flag (missing / false = hidden). */
export function isContextLayerVisible(project) {
  return project?.contextLayerVisible === true;
}

/**
 * Context-layer hide rule: Plans follow `contextLayerVisible`;
 * unknown future planes stay hidden. Document nodes never hide here.
 * @param {object} project
 * @param {object|string} nodeOrId
 */
export function isHiddenByContextLayer(project, nodeOrId) {
  if (!project || nodeOrId == null) return false;
  const node =
    typeof nodeOrId === 'string'
      ? (project.nodes || []).find(n => n.id === nodeOrId)
      : nodeOrId;
  if (!node) return false;
  const layer = normalizeNodeLayer(node.layer);
  if (layer === LAYER_DOCUMENT) return false;
  if (layer === LAYER_CONTEXT) return !isContextLayerVisible(project);
  return true;
}

/** True when the edge is a document-order path (missing fields = document + path). */
export function isDocumentPathEdge(edge) {
  if (!edge) return false;
  return (
    normalizeEdgeLayer(edge.layer) === LAYER_DOCUMENT &&
    normalizeEdgeRole(edge.role) === ROLE_PATH
  );
}

/** Path edges only — Active path, path connect, and path rewire. */
export function documentPathEdges(project) {
  return (project?.edges || []).filter(isDocumentPathEdge);
}

/** True when the edge is a Plan → document attachment. */
export function isContextAttachEdge(edge) {
  if (!edge) return false;
  return (
    normalizeEdgeLayer(edge.layer) === LAYER_CONTEXT &&
    normalizeEdgeRole(edge.role) === ROLE_ATTACH
  );
}

/** Attach edges only — Plan ↔ document, never Active path. */
export function contextAttachEdges(project) {
  return (project?.edges || []).filter(isContextAttachEdge);
}

/** True when the edge is a Plan ↔ Plan free link. */
export function isContextLinkEdge(edge) {
  if (!edge) return false;
  return (
    normalizeEdgeLayer(edge.layer) === LAYER_CONTEXT &&
    normalizeEdgeRole(edge.role) === ROLE_LINK
  );
}

/** Link edges only — Plan ↔ Plan clustering, never Active path. */
export function contextLinkEdges(project) {
  return (project?.edges || []).filter(isContextLinkEdge);
}

/**
 * Canvas visual class for an edge. Attach and link hide with the Plans layer.
 * @returns {'path'|'attach'|'link'|'hidden'}
 */
export function edgeVisualKind(project, edge) {
  if (!edge) return 'hidden';
  if (isDocumentPathEdge(edge)) return 'path';
  if (isContextAttachEdge(edge)) {
    return isContextLayerVisible(project) ? 'attach' : 'hidden';
  }
  if (isContextLinkEdge(edge)) {
    return isContextLayerVisible(project) ? 'link' : 'hidden';
  }
  return 'hidden';
}
