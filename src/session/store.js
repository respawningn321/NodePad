/**
 * Session store — thin live state only.
 *
 * Owns: project, selection, edit mode, undo/redo stacks, autosave scheduling
 * (localStorage always; bound-file disk autosave via setDiskAutosave),
 * and disk dirty/save trust (distinct from localStorage crash recovery).
 * Mutation commands live in graphCommands / hierarchyCommands / documentCommands /
 * mailCommands.
 */

import {
  createProject,
  loadProject,
  autosaveProject,
  loadAutosave,
  clearAutosave
} from '../model/project.js';
import { applyNewProjectAppSettings } from '../model/appSettings.js';
import { syncIdCounterFromProject } from '../model/node.js';
import { syncEdgeIdCounterFromProject } from '../model/edge.js';
import {
  createDiskStatusTracker,
  describeDiskStatus
} from './diskStatus.js';

const MAX_UNDO = 50;

function freshProject() {
  return applyNewProjectAppSettings(createProject());
}

let project = freshProject();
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
/** Disk trust vs last successful project-file Save (not localStorage). */
const diskStatus = createDiskStatusTracker();

/** Debounce for bound-file disk autosave (slower than localStorage crash recovery). */
export const DISK_AUTOSAVE_DELAY_MS = 2000;

let diskAutosaveTimer = null;
let diskAutosaveEpoch = 0;
let diskAutosaveChain = Promise.resolve();
/** @type {{ isAvailable?: () => boolean, write: (project: object) => Promise<{ ok?: boolean, reason?: string, fileName?: string }>, onSaved?: (fileName?: string) => void, onFailed?: (err?: unknown) => void } | null} */
let diskAutosave = null;

/**
 * Register the bound-file disk autosave adapter (composition root).
 * @param {{ isAvailable?: () => boolean, write: (project: object) => Promise<{ ok?: boolean, reason?: string, fileName?: string }>, onSaved?: (fileName?: string) => void, onFailed?: (err?: unknown) => void } | null} adapter
 */
export function setDiskAutosave(adapter) {
  diskAutosave = adapter && typeof adapter.write === 'function' ? adapter : null;
}

function cancelDiskAutosaveTimer() {
  if (diskAutosaveTimer) {
    clearTimeout(diskAutosaveTimer);
    diskAutosaveTimer = null;
  }
}

function invalidateDiskAutosave() {
  cancelDiskAutosaveTimer();
  diskAutosaveEpoch += 1;
}

function queueDiskAutosave() {
  if (!diskAutosave) return;
  if (typeof diskAutosave.isAvailable === 'function' && !diskAutosave.isAvailable()) return;
  cancelDiskAutosaveTimer();
  diskAutosaveTimer = setTimeout(() => {
    diskAutosaveTimer = null;
    void flushDiskAutosave();
  }, DISK_AUTOSAVE_DELAY_MS);
}

async function runDiskAutosave() {
  if (!diskAutosave || typeof diskAutosave.write !== 'function') return;
  if (typeof diskAutosave.isAvailable === 'function' && !diskAutosave.isAvailable()) return;
  if (!diskStatus.get().dirty) return;

  const epoch = diskAutosaveEpoch;
  try {
    const result = await diskAutosave.write(project);
    if (!result || !result.ok) {
      if (result && result.reason === 'failed') {
        diskStatus.markSaveFailed();
        if (typeof diskAutosave.onFailed === 'function') diskAutosave.onFailed();
      }
      return;
    }
    if (epoch === diskAutosaveEpoch) {
      diskStatus.markSaved(result.fileName);
      if (typeof diskAutosave.onSaved === 'function') diskAutosave.onSaved(result.fileName);
    }
  } catch (err) {
    diskStatus.markSaveFailed();
    if (typeof diskAutosave.onFailed === 'function') diskAutosave.onFailed(err);
  }
}

async function runDiskAutosaveLoop() {
  while (diskStatus.get().dirty) {
    if (!diskAutosave) return;
    if (typeof diskAutosave.isAvailable === 'function' && !diskAutosave.isAvailable()) return;
    const epochBefore = diskAutosaveEpoch;
    await runDiskAutosave();
    if (diskStatus.get().dirty && diskAutosaveEpoch === epochBefore) return;
  }
}

/** Flush pending bound-file disk autosave (tests, leave, significant changes). */
export function flushDiskAutosave() {
  cancelDiskAutosaveTimer();
  const next = diskAutosaveChain.then(runDiskAutosaveLoop, runDiskAutosaveLoop);
  diskAutosaveChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function clearEditIfOutsideSelection() {
  if (editingNodeId && !selectedIds.includes(editingNodeId)) {
    editingNodeId = null;
    editingField = null;
  }
}

/** @type {(() => void)[]} */
const projectReplaceHooks = [];

/**
 * Register a New / Open / restore reset (dismissed tabs, Task drafts).
 * Hooks append so Mail and Package View can both register.
 * @param {(() => void)|null} fn
 */
export function setProjectReplaceHook(fn) {
  if (typeof fn !== 'function') return;
  if (!projectReplaceHooks.includes(fn)) projectReplaceHooks.push(fn);
}

function notifyProjectReplace() {
  for (const fn of projectReplaceHooks) fn();
}

/** Queue localStorage autosave only (does not change disk dirty). */
function queueAutosaveOnly() {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    autosaveProject(project);
  }, 200);
}

/**
 * After a graph/content mutation: mark disk dirty and schedule autosave.
 * @internal command modules
 */
export function scheduleAutosave() {
  diskAutosaveEpoch += 1;
  diskStatus.markDirty();
  queueAutosaveOnly();
  queueDiskAutosave();
}

/** Flush autosave immediately (before unload / after big actions) */
export function flushAutosave() {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  autosaveProject(project);
  void flushDiskAutosave();
}

/** @returns {import('./diskStatus.js').DiskStatus} */
export function getDiskStatus() {
  return diskStatus.get();
}

/** User-facing disk status label for chrome. */
export function getDiskStatusLabel() {
  return describeDiskStatus(diskStatus.get());
}

/** Successful disk Save cleared dirty / set file name. */
export function markDiskSaved(fileName) {
  diskStatus.markSaved(fileName);
}

/** Failed disk Save (not user cancel). */
export function markDiskSaveFailed() {
  diskStatus.markSaveFailed();
}

/** Re-export pure label helper for tests / chrome. */
export { describeDiskStatus };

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
  notifyProjectReplace();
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

/** Whether Undo would change the project (history stack non-empty). */
export function canUndo() {
  return undoStack.length > 0;
}

/** Whether Redo would change the project (redo stack non-empty). */
export function canRedo() {
  return redoStack.length > 0;
}

/**
 * History availability for chrome enable/disable.
 * @returns {{ canUndo: boolean, canRedo: boolean }}
 */
export function getHistoryAvailability() {
  return { canUndo: canUndo(), canRedo: canRedo() };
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

/**
 * New still confirms when it would wipe a restored/live session that has nodes.
 * @param {object} [project]
 */
export function shouldConfirmNewProject(project = getState()) {
  return !!(project && Array.isArray(project.nodes) && project.nodes.length > 0);
}

/** Reset to empty project */
export function newProject() {
  pushUndo();
  invalidateDiskAutosave();
  project = freshProject();
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  notifyProjectReplace();
  clearAutosave();
  diskStatus.resetForNew();
  return project;
}

/**
 * Load project from parsed object/string (disk Open).
 * @param {unknown} data
 * @param {{ fileName?: string|null }} [opts]
 */
export function loadIntoState(data, opts = {}) {
  invalidateDiskAutosave();
  project = loadProject(data);
  selectedIds = [];
  editingNodeId = null;
  editingField = null;
  undoStack = [];
  redoStack = [];
  notifyProjectReplace();
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
  diskStatus.resetForOpen(opts.fileName || null);
  queueAutosaveOnly();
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
  notifyProjectReplace();
  syncIdCounterFromProject(project);
  syncEdgeIdCounterFromProject(project);
  diskStatus.resetForAutosaveRestore();
  return true;
}

/** Viewport / light mutations that should require disk Save */
export function markDirty() {
  scheduleAutosave();
}
