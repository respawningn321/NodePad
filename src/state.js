/**
 * Single source of truth + simple store
 */

import {
  createProject,
  loadProject,
  snapToGrid,
  autosaveProject,
  loadAutosave,
  clearAutosave
} from './model/project.js';
import {
  createNode,
  moveNode,
  toggleCollapse,
  deleteNode,
  duplicateNode,
  setNodeHeight,
  syncIdCounterFromProject
} from './model/node.js';
import {
  createEdge,
  deleteEdge,
  isEligibleAsHead,
  syncEdgeIdCounterFromProject
} from './model/edge.js';
import { assemble, getReachableNodes } from './model/assembler.js';
import {
  pushNodesForExpand,
  reverseExpandPushes,
  measureNodeHeightFromDom
} from './model/layout.js';

const MAX_UNDO = 50;

let project = createProject();
let selectedNodeId = null;
/** Node currently in content-edit mode (double-click). Null = select-only. */
let editingNodeId = null;
/** Preferred focus target when entering edit: 'title' | 'body' | null */
let editingField = null;
let undoStack = [];
let autosaveTimer = null;

function scheduleAutosave() {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    autosaveProject(project);
  }, 200);
}

/** Flush autosave immediately (before unload / after big actions) */
export function flushAutosave() {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  autosaveProject(project);
}

function pushUndo() {
  undoStack.push(JSON.stringify(project));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
}

/** Get current project state */
export function getState() {
  return project;
}

/** Replace project state (for load / new) */
export function setState(p) {
  project = p;
  selectedNodeId = null;
  undoStack = [];
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
}

/** Get selected node id */
export function getSelected() {
  return selectedNodeId;
}

/** Select a node (does not enter edit mode) */
export function selectNode(nodeId) {
  selectedNodeId = nodeId;
  if (editingNodeId && editingNodeId !== nodeId) {
    editingNodeId = null;
    editingField = null;
  }
}

/** Deselect */
export function deselectAll() {
  selectedNodeId = null;
  editingNodeId = null;
  editingField = null;
}

/** Enter inline edit mode for a node (double-click). field: 'title' | 'body' */
export function startEditing(nodeId, field = 'body') {
  selectedNodeId = nodeId;
  editingNodeId = nodeId;
  editingField = field === 'title' ? 'title' : 'body';
}

/** Leave edit mode */
export function stopEditing() {
  editingNodeId = null;
  editingField = null;
}

/** Currently editing node id, or null */
export function getEditing() {
  return editingNodeId;
}

/** Preferred field to focus when rendering edit mode */
export function getEditingField() {
  return editingField;
}

/** Create a new node at canvas position (already snapped) */
export function addNode(x, y, title = '', content = '') {
  pushUndo();
  const node = createNode(project, snapToGrid(x), snapToGrid(y), title, content);
  selectedNodeId = node.id;
  editingNodeId = null;
  scheduleAutosave();
  return node;
}

/** Move a node (no undo — used during drag; snap/commit separately) */
export function doMoveNode(nodeId, x, y) {
  moveNode(project, nodeId, x, y);
}

/** Commit drag with snap + undo snapshot taken at drag start via beginGesture */
export function commitMoveNode(nodeId, x, y) {
  moveNode(project, nodeId, snapToGrid(x), snapToGrid(y));
  scheduleAutosave();
}

/** Snapshot state before a multi-step gesture (e.g. drag start) */
export function beginGesture() {
  pushUndo();
}

/**
 * Toggle collapse. On expand, caller should render then call finishExpandLayout.
 * On collapse, reverse expand pushes immediately.
 */
export function doToggleCollapse(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return { expanded: false };

  pushUndo();

  if (node.collapsed) {
    // Expanding
    node.collapsed = false;
    scheduleAutosave();
    return { expanded: true, nodeId };
  }

  // Collapsing — restore positions first, then collapse
  reverseExpandPushes(project, node);
  node.collapsed = true;
  // HEAD keeps a taller collapsed height so the note/title stays visible
  const isHead = project.headId === nodeId;
  node.height = isHead ? 58 : 36;
  scheduleAutosave();
  return { expanded: false, nodeId };
}

/**
 * After expanding + first paint, measure height and push neighbors.
 * Call after renderAllNodes so DOM height is real.
 */
export function finishExpandLayout(nodeId) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || node.collapsed) return;

  const measured = measureNodeHeightFromDom(nodeId);
  if (measured) node.height = measured;

  pushNodesForExpand(project, nodeId);
  scheduleAutosave();
}

/** Delete selected node */
export function doDeleteSelected() {
  if (!selectedNodeId) return false;
  pushUndo();
  deleteNode(project, selectedNodeId);
  selectedNodeId = null;
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return true;
}

/** Delete a specific node */
export function doDeleteNode(nodeId) {
  if (!nodeId) return false;
  pushUndo();
  deleteNode(project, nodeId);
  if (selectedNodeId === nodeId) selectedNodeId = null;
  if (editingNodeId === nodeId) {
    editingNodeId = null;
    editingField = null;
  }
  scheduleAutosave();
  return true;
}

/** Duplicate selected node; selects the new node */
export function doDuplicateSelected() {
  if (!selectedNodeId) return null;
  pushUndo();
  const copy = duplicateNode(project, selectedNodeId);
  if (copy) {
    selectedNodeId = copy.id;
    editingNodeId = null;
    editingField = null;
  }
  scheduleAutosave();
  return copy;
}

/** Duplicate a specific node */
export function doDuplicateNode(nodeId) {
  if (!nodeId) return null;
  pushUndo();
  const copy = duplicateNode(project, nodeId);
  if (copy) {
    selectedNodeId = copy.id;
    editingNodeId = null;
  }
  scheduleAutosave();
  return copy;
}

/** Set head node (must have zero incoming edges) */
export function doSetHead(nodeId) {
  if (!nodeId || !isEligibleAsHead(project, nodeId)) return false;
  if (project.headId === nodeId) return true;
  pushUndo();
  // Drop edges into the new HEAD (it cannot have a top handle)
  project.edges = project.edges.filter(e => e.target !== nodeId);
  project.headId = nodeId;
  scheduleAutosave();
  return true;
}

/** Try to connect two nodes (source bottom → target top) with undo */
export function tryConnect(sourceId, targetId) {
  pushUndo();
  const success = createEdge(project, sourceId, targetId);
  if (!success) {
    undoStack.pop();
  } else {
    scheduleAutosave();
  }
  return success;
}

/** Delete edge by id */
export function doDeleteEdge(edgeId) {
  if (!project.edges.some(e => e.id === edgeId)) return false;
  pushUndo();
  deleteEdge(project, edgeId);
  scheduleAutosave();
  return true;
}

/** Update node title/content from editors */
export function updateNodeField(nodeId, field, value) {
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || (field !== 'title' && field !== 'content')) return;
  node[field] = value;
  scheduleAutosave();
}

/** Code View spacing: 'single' | 'double' */
export function setCodeSpacing(mode) {
  const next = mode === 'single' ? 'single' : 'double';
  if (project.codeSpacing === next) return project.codeSpacing;
  pushUndo();
  project.codeSpacing = next;
  scheduleAutosave();
  return project.codeSpacing;
}

export function getCodeSpacing() {
  return project.codeSpacing === 'single' ? 'single' : 'double';
}

/** Store measured height after render */
export function doSetNodeHeight(nodeId, height) {
  setNodeHeight(project, nodeId, height);
}

/** Get assembled code */
export function getCodeView() {
  return assemble(project);
}

/** Get reachable set */
export function getReachable() {
  return getReachableNodes(project);
}

/** Toggle code view open flag */
export function toggleCodeView() {
  project.codeViewOpen = !project.codeViewOpen;
  scheduleAutosave();
  return project.codeViewOpen;
}

/** Set code view open */
export function setCodeViewOpen(open) {
  project.codeViewOpen = !!open;
  scheduleAutosave();
}

/** Toggle show titles in code view */
export function toggleShowTitles() {
  project.showTitlesInCodeView = !project.showTitlesInCodeView;
  scheduleAutosave();
  return project.showTitlesInCodeView;
}

/** Undo last action */
export function undo() {
  if (undoStack.length === 0) return false;
  project = JSON.parse(undoStack.pop());
  selectedNodeId = null;
  editingNodeId = null;
  editingField = null;
  scheduleAutosave();
  return true;
}

/** Save project name */
export function saveName(name) {
  project.name = name || 'untitled';
  scheduleAutosave();
}

/** Reset to empty project */
export function newProject() {
  pushUndo();
  project = createProject();
  selectedNodeId = null;
  editingNodeId = null;
  editingField = null;
  clearAutosave();
  return project;
}

/** Load project from parsed object/string */
export function loadIntoState(data) {
  project = loadProject(data);
  selectedNodeId = null;
  editingNodeId = null;
  editingField = null;
  undoStack = [];
  scheduleAutosave();
  return project;
}

/** Restore from localStorage autosave if present */
export function tryRestoreAutosave() {
  const saved = loadAutosave();
  if (!saved) return false;
  project = saved;
  selectedNodeId = null;
  editingNodeId = null;
  editingField = null;
  undoStack = [];
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
  return true;
}

export function markDirty() {
  scheduleAutosave();
}
