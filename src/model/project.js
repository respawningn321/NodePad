/**
 * Project — create / load / save project + local autosave
 */

import { syncIdCounterFromProject } from './node.js';
import { syncEdgeIdCounterFromProject } from './edge.js';
import { normalizeProjectHierarchy } from './hierarchy.js';

const GRID = 20;
const AUTOSAVE_KEY = 'nodecode_autosave_v1';

/** Create an empty v0.1 project (multi-Head, activeHeadId, no auto-Head) */
export function createProject() {
  return {
    version: 2,
    name: 'untitled',
    activeHeadId: null,
    /** Ordered Head ids open as Code View tabs (1.3) */
    openTabIds: [],
    showTitlesInCodeView: true,
    /** 'single' = one newline between nodes; 'double' = blank line between */
    codeSpacing: 'double',
    codeViewOpen: false,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [],
    edges: []
  };
}

/** Load a project from JSON string, validate, sync id counters */
export function loadProject(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;

  if (!data || typeof data !== 'object') {
    throw new Error('Invalid project: expected an object');
  }
  if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
    throw new Error('Invalid project: nodes and edges arrays required');
  }

  // Missing version, version < 2, or legacy headId-only payloads are v0.
  const rawVersion = data.version;
  const isLegacy =
    rawVersion == null ||
    Number(rawVersion) < 2 ||
    (data.headId != null && data.activeHeadId == null && rawVersion == null);

  let project;

  if (isLegacy) {
    // v0 → v0.1 migration: promote headId → activeHeadId, mark that node isHead
    const legacyHeadId = data.activeHeadId ?? data.headId ?? null;
    project = {
      version: 2,
      name: data.name || 'untitled',
      activeHeadId: legacyHeadId,
      openTabIds: Array.isArray(data.openTabIds) ? data.openTabIds.slice() : [],
      showTitlesInCodeView: data.showTitlesInCodeView !== false,
      codeSpacing: data.codeSpacing === 'single' ? 'single' : 'double',
      codeViewOpen: !!data.codeViewOpen,
      viewport: {
        x: data.viewport?.x ?? 0,
        y: data.viewport?.y ?? 0,
        zoom: data.viewport?.zoom ?? 1
      },
      nodes: (data.nodes || []).map(n =>
        normalizeNode({
          ...n,
          isHead: !!n.isHead,
          documentType: n.documentType || 'plain'
        })
      ),
      edges: (data.edges || []).map(normalizeEdge)
    };
    if (legacyHeadId) {
      const headNode = project.nodes.find(n => n.id === legacyHeadId);
      if (headNode) {
        headNode.isHead = true;
        headNode.documentType = headNode.documentType || 'plain';
      }
    }
  } else {
    project = {
      version: Number(data.version) || 2,
      name: data.name || 'untitled',
      activeHeadId: data.activeHeadId ?? null,
      openTabIds: Array.isArray(data.openTabIds) ? data.openTabIds.slice() : [],
      showTitlesInCodeView: data.showTitlesInCodeView !== false,
      codeSpacing: data.codeSpacing === 'single' ? 'single' : 'double',
      codeViewOpen: !!data.codeViewOpen,
      viewport: {
        x: data.viewport?.x ?? 0,
        y: data.viewport?.y ?? 0,
        zoom: data.viewport?.zoom ?? 1
      },
      nodes: (data.nodes || []).map(normalizeNode),
      edges: (data.edges || []).map(normalizeEdge)
    };
  }

  if (!Array.isArray(project.openTabIds)) project.openTabIds = [];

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

  // Heads never accept incoming edges
  const headIds = new Set(project.nodes.filter(n => n.isHead).map(n => n.id));
  if (headIds.size > 0) {
    project.edges = project.edges.filter(e => !headIds.has(e.target));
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

  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);

  return project;
}

function normalizeNode(n) {
  // Markdown fields default on load so older projects stay valid
  const titleType = normalizeTitleTypeField(n.titleType);
  const contentType = normalizeContentTypeField(n.contentType);
  const containerType = normalizeContainerTypeField(n.containerType);
  return {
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
    contentBandHeight:
      typeof n.contentBandHeight === 'number' ? n.contentBandHeight : null,
    // Layout bookkeeping for expand/collapse gap restore
    expandPushes: Array.isArray(n.expandPushes) ? n.expandPushes : null,
    // Free object for Head / type-specific options (spacing, indentSize, …)
    settings:
      n.settings && typeof n.settings === 'object' ? { ...n.settings } : {}
  };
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

function normalizeEdge(e) {
  return {
    id: e.id,
    source: e.source,
    target: e.target
  };
}

/** Serialize project for save (clean, human-readable) */
export function serializeProject(project) {
  return JSON.stringify(
    {
      version: project.version,
      name: project.name,
      activeHeadId: project.activeHeadId,
      openTabIds: Array.isArray(project.openTabIds) ? project.openTabIds : [],
      showTitlesInCodeView: project.showTitlesInCodeView,
      codeSpacing: project.codeSpacing === 'single' ? 'single' : 'double',
      codeViewOpen: project.codeViewOpen,
      viewport: project.viewport,
      nodes: project.nodes.map(n => ({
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
        contentBandHeight: n.contentBandHeight || null,
        expandPushes: n.expandPushes || null,
        settings:
          n.settings && typeof n.settings === 'object' ? { ...n.settings } : {}
      })),
      edges: project.edges
    },
    null,
    2
  );
}

/**
 * Legacy download-only save (fallback). Prefer saveProjectToDisk from fileStore.js.
 */
export function saveProject(project) {
  const blob = new Blob([serializeProject(project)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (project.name || 'untitled').replace(/[^a-z0-9._-]/gi, '_') + '.json';
  a.click();
  URL.revokeObjectURL(url);
}

/** Persist to localStorage so refresh keeps work */
export function autosaveProject(project) {
  try {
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

/** Snap position to grid */
export function snapToGrid(value) {
  return Math.round(value / GRID) * GRID;
}

export { GRID, AUTOSAVE_KEY };
