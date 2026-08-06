/**
 * Session store — thin live state only.
 *
 * Owns: project, selection, edit mode, undo/redo stacks, autosave scheduling.
 * Mutation commands live in graphCommands / hierarchyCommands / documentCommands.
 */

import {
  createProject,
  loadProject,
  autosaveProject,
  loadAutosave,
  clearAutosave
} from '../model/project.js';
import { syncIdCounterFromProject } from '../model/node.js';
import { syncEdgeIdCounterFromProject } from '../model/edge.js';

const MAX_UNDO = 50;

let project = createProject();
/** Ordered selection (selection order matters for chain-connect). */
let selectedIds = [];
/** Node currently in content-edit mode (double-click). Null = select-only. */
let editingNodeId = null;
/** Preferred focus target when entering edit: 'title' | 'body' | null */
let editingField = null;
let undoStack = [];
/** Snapshots restored by undo; cleared on a new mutation (pushUndo). */
let redoStack = [];
let autosaveTimer = null;

function clearEditIfOutsideSelection() {
  if (editingNodeId && !selectedIds.includes(editingNodeId)) {
    editingNodeId = null;
    editingField = null;
  }
}

/** @internal command modules */
export function scheduleAutosave() {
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

/** @internal command modules — snapshot project for undo (clears redo) */
export function pushUndo() {
  undoStack.push(JSON.stringify(project));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  redoStack = [];
}

/** @internal command modules — drop last undo frame (failed mutation) */
export function popUndo() {
  if (undoStack.length) undoStack.pop();
}

/** Get current project state */
export function getState() {
  return project;
}

/** @internal alias for command modules */
export function getProject() {
  return project;
}

/** Replace project state (for load / new) */
export function setState(p) {
  project = p;
  selectedIds = [];
  undoStack = [];
  redoStack = [];
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
}

/**
 * Primary selected node id (last in selection order), or null.
 * Kept for single-node APIs / context focus.
 */
export function getSelected() {
  return selectedIds.length ? selectedIds[selectedIds.length - 1] : null;
}

/** Full ordered selection (copy) */
export function getSelectedIds() {
  return selectedIds.slice();
}

/**
 * Select a node (does not enter edit mode).
 * @param {string|null} nodeId
 * @param {{ additive?: boolean }} [opts] additive=true → Ctrl+click toggle
 */
export function selectNode(nodeId, opts = {}) {
  if (!nodeId) {
    selectedIds = [];
    clearEditIfOutsideSelection();
    return;
  }

  if (opts.additive) {
    const idx = selectedIds.indexOf(nodeId);
    if (idx >= 0) {
      selectedIds = selectedIds.filter(id => id !== nodeId);
    } else {
      selectedIds = [...selectedIds, nodeId];
    }
  } else {
    selectedIds = [nodeId];
  }

  clearEditIfOutsideSelection();
}

/** Replace selection with the given ordered ids (e.g. marquee) */
export function setSelection(ids) {
  const seen = new Set();
  selectedIds = [];
  for (const id of ids || []) {
    if (!id || seen.has(id)) continue;
    if (!project.nodes.some(n => n.id === id)) continue;
    seen.add(id);
    selectedIds.push(id);
  }
  clearEditIfOutsideSelection();
}

/** Deselect */
export function deselectAll() {
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
}

/** Enter inline edit mode for a node (double-click). field: 'title' | 'body' */
export function startEditing(nodeId, field = 'body') {
  if (!selectedIds.includes(nodeId)) selectedIds = [nodeId];
  else {
    // Move edited node to end (primary)
    selectedIds = [...selectedIds.filter(id => id !== nodeId), nodeId];
  }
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

/**
 * Resolve the id list for bulk selection actions.
 * Prefer an explicit list (e.g. captured at context-menu open).
 * @internal command modules
 */
export function resolveSelectionIds(ids) {
  if (ids && ids.length) {
    const seen = new Set();
    const list = [];
    for (const id of ids) {
      if (!id || seen.has(id)) continue;
      if (!project.nodes.some(n => n.id === id)) continue;
      seen.add(id);
      list.push(id);
    }
    return list;
  }
  return selectedIds.slice();
}

/**
 * Replace selection and clear or set edit mode.
 * @internal command modules
 * @param {string[]} ids
 * @param {{ editingId?: string|null, editingField?: string|null }} [edit]
 */
export function applySelectionAfterCommand(ids, edit = {}) {
  selectedIds = ids ? ids.slice() : [];
  if (edit.editingId) {
    editingNodeId = edit.editingId;
    editingField = edit.editingField === 'title' ? 'title' : 'body';
  } else {
    editingNodeId = null;
    editingField = null;
  }
}

/**
 * Drop hidden ids from selection/edit (e.g. after collapse).
 * @internal
 */
export function filterSelection(predicate) {
  selectedIds = selectedIds.filter(predicate);
  if (editingNodeId && !predicate(editingNodeId)) {
    editingNodeId = null;
    editingField = null;
  }
}

/** Snapshot state before a multi-step gesture (e.g. drag start) */
export function beginGesture() {
  pushUndo();
}

/** Undo last action */
export function undo() {
  if (undoStack.length === 0) return false;
  redoStack.push(JSON.stringify(project));
  if (redoStack.length > MAX_UNDO) redoStack.shift();
  project = JSON.parse(undoStack.pop());
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
  scheduleAutosave();
  return true;
}

/** Redo last undone action */
export function redo() {
  if (redoStack.length === 0) return false;
  undoStack.push(JSON.stringify(project));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  project = JSON.parse(redoStack.pop());
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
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
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  clearAutosave();
  return project;
}

/** Load project from parsed object/string */
export function loadIntoState(data) {
  project = loadProject(data);
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  undoStack = [];
  redoStack = [];
  scheduleAutosave();
  return project;
}

/** Restore from localStorage autosave if present */
export function tryRestoreAutosave() {
  const saved = loadAutosave();
  if (!saved) return false;
  project = saved;
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  undoStack = [];
  redoStack = [];
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
  return true;
}

export function markDirty() {
  scheduleAutosave();
}
