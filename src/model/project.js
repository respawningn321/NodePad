/**
 * Project — create / load / save project + local autosave
 *
 * Ticket 4.3: save/load compatible with all v0.1 fields; v0 projects migrate
 * cleanly (headId → activeHeadId + isHead, documentType defaults to plain).
 * 0.2.1: on-disk version is 3; v2 files load with safe defaults. Autosave
 * uses the same loadProject path.
 */

import { syncIdCounterFromProject } from './node.js';
import { syncEdgeIdCounterFromProject, normalizePathPort } from './edge.js';
import { normalizeProjectHierarchy, sealFilePath } from './hierarchy.js';
import { GRID, snapToGrid } from './containerGeometry.js';
import {
  normalizeNodeLayer,
  normalizeEdgeLayer,
  normalizeEdgeRole,
  isDocumentPathEdge
} from './layers.js';
import { normalizeTransport } from './mailTransport.js';

const AUTOSAVE_KEY = 'nodecode_autosave_v1';

export { GRID, snapToGrid };

/**
 * On-disk project format version. 3 is the 0.3 schema (see Decisions §3.2).
 * v2 files load as 3 with safe defaults; missing 0.2 fields still default
 * the same way (contextLayerVisible false; document layer/path).
 */
export const PROJECT_VERSION = 3;

/** Extension written on Save / download. Open still accepts `.json`. */
export const PROJECT_FILE_EXTENSION = '.nodepad';

/** Extensions the Open picker and file input accept. */
export const PROJECT_OPEN_EXTENSIONS = ['.nodepad', '.json'];

/** Side panel: hidden / Document View / Package View. Migrates `codeViewOpen`. */
export const SIDE_PANEL_HIDDEN = 'hidden';
export const SIDE_PANEL_DOCUMENT = 'document';
export const SIDE_PANEL_PACKAGE = 'package';

/**
 * @param {unknown} value
 * @param {boolean} [codeViewOpen]
 * @returns {'hidden'|'document'|'package'}
 */
export function normalizeSidePanel(value, codeViewOpen) {
  if (
    value === SIDE_PANEL_DOCUMENT ||
    value === SIDE_PANEL_PACKAGE ||
    value === SIDE_PANEL_HIDDEN
  ) {
    return value;
  }
  return codeViewOpen ? SIDE_PANEL_DOCUMENT : SIDE_PANEL_HIDDEN;
}

/**
 * @param {object|null|undefined} project
 * @returns {'hidden'|'document'|'package'}
 */
export function getSidePanel(project) {
  if (!project) return SIDE_PANEL_HIDDEN;
  return normalizeSidePanel(project.sidePanel, project.codeViewOpen);
}

/**
 * Source of truth is `sidePanel`. `codeViewOpen` stays in sync for older readers
 * (true only while Document View is the open mode).
 * @param {object} project
 * @param {unknown} mode
 * @returns {'hidden'|'document'|'package'}
 */
export function writeSidePanel(project, mode) {
  if (!project) return SIDE_PANEL_HIDDEN;
  const next = normalizeSidePanel(mode, false);
  project.sidePanel = next;
  project.codeViewOpen = next === SIDE_PANEL_DOCUMENT;
  return next;
}

/** Top-level keys owned by the schema (others pass through for forward-compat) */
const PROJECT_KNOWN_KEYS = new Set([
  'version',
  'name',
  'activeHeadId',
  'headId', // legacy only — stripped after migrate
  'openTabIds',
  'showTitlesInCodeView', // retired 0.2.4; kept so load strips instead of round-tripping
  'codeSpacing',
  'codeViewOpen',
  'sidePanel',
  'contextLayerVisible',
  'viewport',
  'transport',
  'nodes',
  'edges'
]);

/** Node fields owned by normalizeNode (others pass through) */
const NODE_KNOWN_KEYS = new Set([
  'id',
  'title',
  'content',
  'titleType',
  'contentType',
  'containerType',
  'position',
  'width',
  'height',
  'collapsed',
  'isHead',
  'documentType',
  'isContainer',
  'parentId',
  'children',
  'applyIndentation',
  'manualSize',
  'contentBandHeight',
  'expandPushes',
  'settings',
  'layer',
  'lastPackage',
  'lastPackageTask',
  'lastReply',
  'pendingReview'
]);

/** Create an empty version-3 project (multi-Head, Plans hidden, no auto-Head) */
export function createProject() {
  return {
    version: PROJECT_VERSION,
    name: 'untitled',
    activeHeadId: null,
    /** Ordered Head ids open as Document View tabs (1.3) */
    openTabIds: [],
    /** 'single' = one newline between nodes; 'double' = blank line between */
    codeSpacing: 'double',
    codeViewOpen: false,
    sidePanel: SIDE_PANEL_HIDDEN,
    contextLayerVisible: false,
    viewport: { x: 0, y: 0, zoom: 1 },
    transport: normalizeTransport(null),
    nodes: [],
    edges: []
  };
}

/**
 * True when the payload is older than PROJECT_VERSION and needs migration.
 * - missing version
 * - version &lt; PROJECT_VERSION
 * - has legacy `headId` without `activeHeadId`
 *
 * @param {object} data
 * @returns {boolean}
 */
export function isLegacyProjectData(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.headId != null && (data.activeHeadId == null || data.activeHeadId === '')) {
    return true;
  }
  const rawVersion = data.version;
  if (rawVersion == null || rawVersion === '') return true;
  const n = Number(rawVersion);
  return Number.isFinite(n) && n < PROJECT_VERSION;
}

/**
 * Migrate a raw parsed object to the current PROJECT_VERSION shape.
 * Does not run hierarchy/edge cleanup — call finalizeProject after.
 *
 * Rules (ticket 4.3 + 0.2.1):
 * - old `headId` → that node `isHead: true`, `activeHeadId = headId`
 * - `documentType` defaults to plain text
 * - nodes without container flags remain normal nodes
 * - missing known fields default; unknown keys are kept
 * - version bumped to PROJECT_VERSION
 *
 * @param {object} data
 * @returns {object}
 */
export function migrateProject(data) {
  const legacyHeadId =
    data.activeHeadId != null && data.activeHeadId !== ''
      ? data.activeHeadId
      : data.headId != null && data.headId !== ''
        ? data.headId
        : null;

  const project = {
    version: PROJECT_VERSION,
    name: data.name || 'untitled',
    activeHeadId: legacyHeadId,
    openTabIds: Array.isArray(data.openTabIds) ? data.openTabIds.slice() : [],
    codeSpacing: data.codeSpacing === 'single' ? 'single' : 'double',
    codeViewOpen: !!data.codeViewOpen,
    sidePanel: normalizeSidePanel(data.sidePanel, !!data.codeViewOpen),
    contextLayerVisible: data.contextLayerVisible === true,
    viewport: {
      x: data.viewport?.x ?? 0,
      y: data.viewport?.y ?? 0,
      zoom: data.viewport?.zoom ?? 1
    },
    transport: normalizeTransport(data.transport),
    nodes: (data.nodes || []).map(n =>
      normalizeNode({
        ...n,
        // Preserve explicit isHead; migrate will force head for legacyHeadId
        isHead: !!n.isHead,
        documentType: n.documentType || 'plain'
      })
    ),
    edges: (data.edges || []).map(normalizeEdge)
  };

  // Forward-compatible: keep unknown top-level fields (except headId)
  copyUnknownKeys(data, project, PROJECT_KNOWN_KEYS);

  if (legacyHeadId) {
    const headNode = project.nodes.find(n => n.id === legacyHeadId);
    if (headNode) {
      headNode.isHead = true;
      headNode.documentType = headNode.documentType || 'plain';
    }
  }

  return project;
}

/**
 * Build a current-version project from already-current (or future) data
 * without headId migration.
 * @param {object} data
 * @returns {object}
 */
export function normalizeProjectData(data) {
  const project = {
    version: Number(data.version) || PROJECT_VERSION,
    name: data.name || 'untitled',
    activeHeadId: data.activeHeadId ?? null,
    openTabIds: Array.isArray(data.openTabIds) ? data.openTabIds.slice() : [],
    codeSpacing: data.codeSpacing === 'single' ? 'single' : 'double',
    codeViewOpen: !!data.codeViewOpen,
    sidePanel: normalizeSidePanel(data.sidePanel, !!data.codeViewOpen),
    contextLayerVisible: data.contextLayerVisible === true,
    viewport: {
      x: data.viewport?.x ?? 0,
      y: data.viewport?.y ?? 0,
      zoom: data.viewport?.zoom ?? 1
    },
    transport: normalizeTransport(data.transport),
    nodes: (data.nodes || []).map(normalizeNode),
    edges: (data.edges || []).map(normalizeEdge)
  };
  copyUnknownKeys(data, project, PROJECT_KNOWN_KEYS);
  // Never keep legacy headId on a current-version project
  delete project.headId;
  return project;
}

/**
 * Validate edges/Heads/tabs and sync hierarchy + id counters.
 * Shared by load after migrate or normalize.
 * @param {object} project
 * @returns {object} same project (mutated)
 */
export function finalizeProject(project) {
  if (!Array.isArray(project.openTabIds)) project.openTabIds = [];
  writeSidePanel(
    project,
    normalizeSidePanel(project.sidePanel, project.codeViewOpen)
  );

  const nodeIds = new Set(project.nodes.map(n => n.id));
  project.edges = project.edges.filter(
    e => nodeIds.has(e.source) && nodeIds.has(e.target)
  );

  if (project.activeHeadId && !nodeIds.has(project.activeHeadId)) {
    project.activeHeadId = null;
  }

  // Active root must be a Head (defensive consistency for hand-edited JSON)
  if (project.activeHeadId) {
    const active = project.nodes.find(n => n.id === project.activeHeadId);
    if (active) {
      active.isHead = true;
      active.documentType = active.documentType || 'plain';
    }
  }

  // Heads never accept incoming document path edges (attach/link may target a Head)
  const headIds = new Set(project.nodes.filter(n => n.isHead).map(n => n.id));
  if (headIds.size > 0) {
    project.edges = project.edges.filter(
      e => !(headIds.has(e.target) && isDocumentPathEdge(e))
    );
  }

  // openTabIds: only existing Heads; ensure active Head is listed when set
  project.openTabIds = project.openTabIds.filter(id => headIds.has(id));
  if (project.activeHeadId && headIds.has(project.activeHeadId)) {
    if (!project.openTabIds.includes(project.activeHeadId)) {
      project.openTabIds.push(project.activeHeadId);
    }
  }

  // Hierarchy: dual-link consistency + defaults for v0 files
  normalizeProjectHierarchy(project);

  // File containers are sealed (drop leftover Head↔child / crossing path edges)
  for (const n of project.nodes) {
    if (n.isHead && n.isContainer) sealFilePath(project, n.id);
  }

  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
  stripSecretFields(project);

  return project;
}

/** Load a project from JSON string, validate, migrate if needed, sync id counters */
export function loadProject(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;

  if (!data || typeof data !== 'object') {
    throw new Error('Invalid project: expected an object');
  }
  if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
    throw new Error('Invalid project: nodes and edges arrays required');
  }

  const project = isLegacyProjectData(data)
    ? migrateProject(data)
    : normalizeProjectData(data);

  return finalizeProject(project);
}

/** Copy unknown keys from src onto dest (shallow) for forward-compatible load. */
function copyUnknownKeys(src, dest, knownKeys) {
  if (!src || !dest) return;
  for (const key of Object.keys(src)) {
    if (knownKeys.has(key)) continue;
    if (key === 'headId') continue;
    if (isSecretKey(key)) continue;
    if (dest[key] === undefined) dest[key] = src[key];
  }
}

function normalizeNode(n) {
  // Markdown fields default on load so older projects stay valid
  const titleType = normalizeTitleTypeField(n.titleType);
  const contentType = normalizeContentTypeField(n.contentType);
  const containerType = normalizeContainerTypeField(n.containerType);
  const node = {
    id: n.id,
    title: n.title ?? '',
    content: n.content ?? '',
    titleType,
    contentType,
    containerType,
    position: {
      x: n.position?.x ?? 0,
      y: n.position?.y ?? 0
    },
    width: n.width ?? 320,
    height: n.height ?? 160,
    collapsed: !!n.collapsed,
    isHead: !!n.isHead,
    documentType: n.documentType || 'plain',
    isContainer: !!n.isContainer,
    parentId: n.parentId ?? null,
    children: Array.isArray(n.children) ? n.children.slice() : [],
    applyIndentation: n.applyIndentation !== false,
    // Ticket 4.8: true after user resize-handle; auto-fit shrinks only when false
    manualSize: n.manualSize === true,
    contentBandHeight:
      typeof n.contentBandHeight === 'number' ? n.contentBandHeight : null,
    // Layout bookkeeping for expand/collapse gap restore
    expandPushes: Array.isArray(n.expandPushes) ? n.expandPushes : null,
    // Free object for Head / type-specific options (spacing, indentSize, …)
    settings:
      n.settings && typeof n.settings === 'object' ? { ...n.settings } : {},
    layer: normalizeNodeLayer(n.layer),
    lastPackage: typeof n.lastPackage === 'string' ? n.lastPackage : '',
    lastReply: typeof n.lastReply === 'string' ? n.lastReply : '',
    pendingReview: n.pendingReview === true
  };
  if (typeof n.lastPackageTask === 'string') {
    node.lastPackageTask = n.lastPackageTask;
  }
  // Forward-compatible: keep unknown node fields (ticket 4.3)
  copyUnknownKeys(n, node, NODE_KNOWN_KEYS);
  return node;
}

const TITLE_TYPE_SET = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'hr',
  'plain'
]);
const CONTENT_TYPE_SET = new Set([
  'paragraph',
  'ul',
  'ol',
  'code',
  'plain'
]);
const CONTAINER_TYPE_SET = new Set(['none', 'ul', 'ol']);

function normalizeTitleTypeField(value) {
  const t = String(value ?? '')
    .toLowerCase()
    .trim();
  return TITLE_TYPE_SET.has(t) ? t : 'h1';
}

function normalizeContentTypeField(value) {
  const t = String(value ?? '')
    .toLowerCase()
    .trim();
  return CONTENT_TYPE_SET.has(t) ? t : 'paragraph';
}

function normalizeContainerTypeField(value) {
  const t = String(value ?? '')
    .toLowerCase()
    .trim();
  return CONTAINER_TYPE_SET.has(t) ? t : 'none';
}

/** Keys that must never round-trip in a project file (app settings only). */
const PROJECT_SECRET_KEY_SET = new Set([
  'apikey',
  'api_key',
  'apikeys',
  'frontierapikey',
  'secret',
  'secrets',
  'accesstoken',
  'authtoken',
  'authorization'
]);

function isSecretKey(key) {
  return PROJECT_SECRET_KEY_SET.has(String(key).toLowerCase());
}

/** Drop API keys / secret fields from a project payload (mutates). */
function stripSecretFields(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    for (const item of value) stripSecretFields(item);
    return value;
  }
  for (const key of Object.keys(value)) {
    if (isSecretKey(key)) delete value[key];
    else stripSecretFields(value[key]);
  }
  return value;
}

const EDGE_KNOWN_KEYS = new Set([
  'id',
  'source',
  'target',
  'layer',
  'role',
  'sourcePort',
  'targetPort'
]);

function normalizeEdge(e) {
  const edge = {
    id: e.id,
    source: e.source,
    target: e.target,
    layer: normalizeEdgeLayer(e.layer),
    role: normalizeEdgeRole(e.role)
  };
  if (isDocumentPathEdge(edge)) {
    edge.sourcePort = normalizePathPort(e.sourcePort, 'bottom');
    edge.targetPort = normalizePathPort(e.targetPort, 'top');
  }
  // Forward-compatible: keep unknown edge fields (ticket 4.3)
  copyUnknownKeys(e, edge, EDGE_KNOWN_KEYS);
  return edge;
}

/** Emit at least PROJECT_VERSION; keep a newer on-disk version as-is. */
function emitProjectVersion(version) {
  const n = Number(version);
  if (!Number.isFinite(n) || n < PROJECT_VERSION) return PROJECT_VERSION;
  return n;
}

/** Serialize project for save (clean, human-readable, git-friendly pretty JSON) */
export function serializeProject(project) {
  const payload = {
    version: emitProjectVersion(project.version),
    name: project.name,
    activeHeadId: project.activeHeadId,
    openTabIds: Array.isArray(project.openTabIds) ? project.openTabIds : [],
    codeSpacing: project.codeSpacing === 'single' ? 'single' : 'double',
    codeViewOpen: getSidePanel(project) === SIDE_PANEL_DOCUMENT,
    sidePanel: getSidePanel(project),
    contextLayerVisible: project.contextLayerVisible === true,
    viewport: project.viewport,
    transport: normalizeTransport(project.transport),
    nodes: project.nodes.map(n => {
      const out = {
        id: n.id,
        title: n.title,
        content: n.content,
        titleType: n.titleType || 'h1',
        contentType: n.contentType || 'paragraph',
        containerType: n.containerType || 'none',
        position: n.position,
        width: n.width,
        height: n.height,
        collapsed: n.collapsed,
        isHead: !!n.isHead,
        documentType: n.documentType || 'plain',
        isContainer: !!n.isContainer,
        parentId: n.parentId ?? null,
        children: Array.isArray(n.children) ? n.children : [],
        applyIndentation: n.applyIndentation !== false,
        manualSize: n.manualSize === true,
        contentBandHeight: n.contentBandHeight || null,
        expandPushes: n.expandPushes || null,
        settings:
          n.settings && typeof n.settings === 'object' ? { ...n.settings } : {},
        layer: normalizeNodeLayer(n.layer)
      };
      if (typeof n.lastPackage === 'string' && n.lastPackage) {
        out.lastPackage = n.lastPackage;
      }
      if (typeof n.lastPackageTask === 'string') {
        out.lastPackageTask = n.lastPackageTask;
      }
      if (typeof n.lastReply === 'string' && n.lastReply) {
        out.lastReply = n.lastReply;
      }
      if (n.pendingReview === true) out.pendingReview = true;
      // Round-trip unknown node fields
      copyUnknownKeys(n, out, NODE_KNOWN_KEYS);
      return out;
    }),
    edges: (project.edges || []).map(e => {
      const out = {
        id: e.id,
        source: e.source,
        target: e.target,
        layer: normalizeEdgeLayer(e.layer),
        role: normalizeEdgeRole(e.role)
      };
      if (isDocumentPathEdge(out)) {
        out.sourcePort = normalizePathPort(e.sourcePort, 'bottom');
        out.targetPort = normalizePathPort(e.targetPort, 'top');
      }
      copyUnknownKeys(e, out, EDGE_KNOWN_KEYS);
      return out;
    })
  };
  // Round-trip unknown top-level fields (never emit legacy headId)
  copyUnknownKeys(project, payload, PROJECT_KNOWN_KEYS);
  delete payload.headId;
  stripSecretFields(payload);
  return JSON.stringify(payload, null, 2);
}

/**
 * Legacy download-only save (fallback). Prefer saveProjectToDisk from fileStore.js.
 */
export function saveProject(project) {
  const blob = new Blob([serializeProject(project)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download =
    (project.name || 'untitled').replace(/[^a-z0-9._-]/gi, '_') + PROJECT_FILE_EXTENSION;
  a.click();
  URL.revokeObjectURL(url);
}

/** Persist to localStorage so refresh keeps work */
export function autosaveProject(project) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(AUTOSAVE_KEY, serializeProject(project));
  } catch (err) {
    console.warn('autosave failed', err);
  }
}

/** Load last autosaved project, or null */
export function loadAutosave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    return loadProject(raw);
  } catch {
    return null;
  }
}

/** Clear autosave (used for New Project) */
export function clearAutosave() {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* ignore */
  }
}

export { AUTOSAVE_KEY };
