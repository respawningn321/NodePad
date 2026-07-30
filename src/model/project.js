/**
 * Project — create / load / save project + local autosave
 */

import { syncIdCounterFromProject } from './node.js';
import { syncEdgeIdCounterFromProject } from './edge.js';

const GRID = 20;
const AUTOSAVE_KEY = 'nodecode_autosave_v1';

/** Create an empty project */
export function createProject() {
  return {
    version: 1,
    name: 'untitled',
    headId: null,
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

  const project = {
    version: data.version ?? 1,
    name: data.name || 'untitled',
    headId: data.headId ?? null,
    showTitlesInCodeView: data.showTitlesInCodeView !== false,
    codeSpacing: data.codeSpacing === 'single' ? 'single' : 'double',
    codeViewOpen: !!data.codeViewOpen,
    viewport: {
      x: data.viewport?.x ?? 0,
      y: data.viewport?.y ?? 0,
      zoom: data.viewport?.zoom ?? 1
    },
    nodes: data.nodes.map(normalizeNode),
    edges: data.edges.map(normalizeEdge)
  };

  const nodeIds = new Set(project.nodes.map(n => n.id));
  project.edges = project.edges.filter(
    e => nodeIds.has(e.source) && nodeIds.has(e.target)
  );

  if (project.headId && !nodeIds.has(project.headId)) {
    project.headId = null;
  }

  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);

  return project;
}

function normalizeNode(n) {
  return {
    id: n.id,
    title: n.title ?? '',
    content: n.content ?? '',
    position: {
      x: n.position?.x ?? 0,
      y: n.position?.y ?? 0
    },
    width: n.width ?? 320,
    height: n.height ?? 160,
    collapsed: !!n.collapsed,
    // Layout bookkeeping for expand/collapse gap restore
    expandPushes: Array.isArray(n.expandPushes) ? n.expandPushes : null
  };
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
      headId: project.headId,
      showTitlesInCodeView: project.showTitlesInCodeView,
      codeSpacing: project.codeSpacing === 'single' ? 'single' : 'double',
      codeViewOpen: project.codeViewOpen,
      viewport: project.viewport,
      nodes: project.nodes.map(n => ({
        id: n.id,
        title: n.title,
        content: n.content,
        position: n.position,
        width: n.width,
        height: n.height,
        collapsed: n.collapsed,
        expandPushes: n.expandPushes || null
      })),
      edges: project.edges
    },
    null,
    2
  );
}

/** Save project as a downloadable JSON file */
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

/** Open a file picker and load a project */
export async function loadProjectFromFile() {
  if (window.showOpenFilePicker) {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: 'NodeCode Project', accept: { 'application/json': ['.json'] } }],
      multiple: false
    });
    const file = await handle.getFile();
    const text = await file.text();
    return loadProject(text);
  }

  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) {
        reject(new Error('No file selected'));
        return;
      }
      try {
        const text = await file.text();
        resolve(loadProject(text));
      } catch (err) {
        reject(err);
      }
    });
    input.click();
  });
}

/** Snap position to grid */
export function snapToGrid(value) {
  return Math.round(value / GRID) * GRID;
}

export { GRID, AUTOSAVE_KEY };
