/**
 * Project file storage — in-place save via File System Access API
 *
 * - Remembers a projects directory (user picks once, e.g. ./projects)
 * - Remembers the open file handle so Save overwrites (no second copy)
 * - If the project is renamed, writes a new file under the new name
 * - Open starts in the remembered projects directory
 * - Write `.nodepad`; open `.nodepad` and `.json`
 * - Falls back to download / <input type=file> when the API is unavailable
 */

import {
  serializeProject,
  loadProject,
  PROJECT_FILE_EXTENSION,
  PROJECT_OPEN_EXTENSIONS
} from './project.js';

const IDB_NAME = 'nodecode_fs_v1';
const IDB_STORE = 'handles';
const IDB_KEY_DIR = 'projectsDir';
const IDB_KEY_RECENTS = 'recentHandles';

/** @type {FileSystemDirectoryHandle | null} */
let projectsDirHandle = null;
/** @type {FileSystemFileHandle | null} */
let currentFileHandle = null;
/** Base name without .nodepad / .json bound to the current file (sanitized) */
let boundBaseName = null;
/** Display file name including .nodepad or .json */
let currentFileName = null;

// ── IndexedDB for durable directory handles ─────────────────

function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key, value) {
  try {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('fileStore idbSet failed', err);
  }
}

async function idbDelete(key) {
  try {
    const db = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* ignore */
  }
}

async function ensurePermission(handle, mode = 'readwrite') {
  if (!handle) return false;
  const opts = { mode };
  try {
    if ((await handle.queryPermission(opts)) === 'granted') return true;
    if ((await handle.requestPermission(opts)) === 'granted') return true;
  } catch {
    return false;
  }
  return false;
}

// ── Public state ────────────────────────────────────────────

export function supportsInPlaceSave() {
  return typeof window.showDirectoryPicker === 'function' &&
    typeof window.showOpenFilePicker === 'function';
}

export function getBoundFileName() {
  return currentFileName;
}

export function getBoundBaseName() {
  return boundBaseName;
}

export function hasBoundFile() {
  return !!currentFileHandle;
}

/** Clear binding (New project, or after explicit disconnect) */
export function clearFileBinding() {
  currentFileHandle = null;
  currentFileName = null;
  boundBaseName = null;
}

/** Sanitize project name → file base name */
export function sanitizeFileBase(name) {
  const base = (name || 'untitled').trim() || 'untitled';
  return base.replace(/[^a-z0-9._-]/gi, '_').replace(/_+/g, '_');
}

/** Strip a known project extension (`.nodepad` or `.json`) from a file name. */
export function stripProjectFileExtension(fileName) {
  return String(fileName || '').replace(/\.(nodepad|json)$/i, '');
}

/** Disk / download name for a project Save (always `.nodepad`). */
export function projectFileNameFor(project) {
  return sanitizeFileBase(project && project.name) + PROJECT_FILE_EXTENSION;
}

/** File System Access save picker types — write `.nodepad` only. */
export function projectSaveFileTypes() {
  return [
    {
      description: 'NodePad Project',
      // Custom MIME so Chromium does not remap application/json → .json
      accept: { 'application/x-nodepad+json': [PROJECT_FILE_EXTENSION] }
    }
  ];
}

/** File System Access open picker types — `.nodepad` and `.json`. */
export function projectOpenFileTypes() {
  return [
    {
      description: 'NodePad Project',
      accept: {
        'application/x-nodepad+json': [PROJECT_FILE_EXTENSION],
        'application/json': ['.json']
      }
    }
  ];
}

/** Classic `<input type=file>` accept string. */
export function projectOpenInputAccept() {
  return PROJECT_OPEN_EXTENSIONS.join(',') + ',application/json';
}

/**
 * Choose the disk write path for Save / Save As.
 * Permission loss is handled by the writer, not this policy helper.
 *
 * @param {{
 *   saveAs?: boolean,
 *   hasBoundFile?: boolean,
 *   boundBaseName?: string|null,
 *   nextBase?: string,
 *   canUseProjectsDir?: boolean,
 *   canUseSavePicker?: boolean
 * }} [opts]
 * @returns {'overwrite'|'projects-dir'|'save-picker'|'download'}
 */
export function chooseSavePath({
  saveAs = false,
  hasBoundFile = false,
  boundBaseName = null,
  nextBase = '',
  canUseProjectsDir = false,
  canUseSavePicker = false
} = {}) {
  if (saveAs) {
    return canUseSavePicker ? 'save-picker' : 'download';
  }
  if (hasBoundFile && boundBaseName === nextBase) return 'overwrite';
  if (canUseProjectsDir) return 'projects-dir';
  if (canUseSavePicker) return 'save-picker';
  return 'download';
}

/**
 * Disk autosave never prompts: overwrite the bound file or skip.
 * @param {{ hasBoundFile?: boolean, permissionGranted?: boolean }} [opts]
 * @returns {'overwrite'|'skip'}
 */
export function chooseDiskAutosavePath({
  hasBoundFile = false,
  permissionGranted = false
} = {}) {
  if (hasBoundFile && permissionGranted) return 'overwrite';
  return 'skip';
}

/**
 * Silent overwrite of the bound file. Never opens a picker.
 * Used for disk autosave when a file is bound.
 * @param {object} project
 * @returns {Promise<{ ok: boolean, method: string, reason?: string, fileName?: string }>}
 */
export async function overwriteBoundProject(project) {
  const handle = currentFileHandle;
  if (!handle) {
    return { ok: false, method: 'skipped', reason: 'unbound' };
  }

  let permissionGranted = true;
  if (typeof handle.queryPermission === 'function') {
    try {
      permissionGranted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
    } catch {
      permissionGranted = false;
    }
  }

  const path = chooseDiskAutosavePath({
    hasBoundFile: true,
    permissionGranted
  });
  if (path !== 'overwrite') {
    return { ok: false, method: 'skipped', reason: 'no-permission' };
  }

  try {
    const text = serializeProject(project);
    await writeToFileHandle(handle, text);
    currentFileName = handle.name || currentFileName;
    return { ok: true, method: 'overwrite', fileName: currentFileName };
  } catch {
    return { ok: false, method: 'failed', reason: 'failed' };
  }
}

// ── Init / projects directory ───────────────────────────────

/** Load remembered projects directory (call once at app start) */
export async function initFileStore() {
  const dir = await idbGet(IDB_KEY_DIR);
  if (dir) {
    const ok = await ensurePermission(dir, 'readwrite');
    if (ok) projectsDirHandle = dir;
    else {
      projectsDirHandle = null;
      await idbDelete(IDB_KEY_DIR);
    }
  }
}

/**
 * Ensure we have a projects folder handle.
 * First time: prompts the user to pick a folder (choose the repo's `projects/`).
 */
export async function ensureProjectsDir({ promptIfMissing = true } = {}) {
  if (projectsDirHandle && (await ensurePermission(projectsDirHandle, 'readwrite'))) {
    return projectsDirHandle;
  }

  if (!promptIfMissing || typeof window.showDirectoryPicker !== 'function') {
    return null;
  }

  // First-time: guide the user
  if (!projectsDirHandle) {
    alert(
      'Choose a folder for NodePad project files.\n\n' +
        'Tip: pick the "projects" folder inside your NodePad directory.\n' +
        'NodePad will remember this folder and save there (no Downloads).'
    );
  }

  try {
    const handle = await window.showDirectoryPicker({
      id: 'nodecode-projects',
      mode: 'readwrite',
      startIn: projectsDirHandle || 'documents'
    });
    projectsDirHandle = handle;
    await idbSet(IDB_KEY_DIR, handle);
    return handle;
  } catch (err) {
    if (err && err.name === 'AbortError') return null;
    throw err;
  }
}

/** Optional: let user re-pick projects folder from UI later */
export async function chooseProjectsDir() {
  projectsDirHandle = null;
  await idbDelete(IDB_KEY_DIR);
  return ensureProjectsDir({ promptIfMissing: true });
}

// ── Write helpers ───────────────────────────────────────────

async function writeToFileHandle(fileHandle, text) {
  const writable = await fileHandle.createWritable();
  await writable.write(text);
  await writable.close();
}

function downloadFallback(project) {
  const fileName = projectFileNameFor(project);
  const blob = new Blob([serializeProject(project)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { method: 'download', fileName };
}

async function writeViaSavePicker(text, nextFileName) {
  const opts = {
    suggestedName: nextFileName,
    types: projectSaveFileTypes()
  };
  if (projectsDirHandle) opts.startIn = projectsDirHandle;
  else opts.startIn = 'documents';

  const handle = await window.showSaveFilePicker(opts);
  await writeToFileHandle(handle, text);
  currentFileHandle = handle;
  currentFileName = handle.name || nextFileName;
  boundBaseName = sanitizeFileBase(stripProjectFileExtension(currentFileName));
  return { method: 'save-picker', fileName: currentFileName };
}

/**
 * Save project to disk.
 *
 * Rules:
 * - Same bound name → overwrite existing file (no second copy)
 * - Renamed project → write a new file under the new name
 * - Save As → always pick a new file (never overwrite / never silent folder write)
 * - No folder yet → ask once for projects directory, then save there
 *
 * @param {object} project
 * @param {{ saveAs?: boolean }} [opts]
 */
export async function saveProjectToDisk(project, { saveAs = false } = {}) {
  const text = serializeProject(project);
  const nextBase = sanitizeFileBase(project.name);
  const nextFileName = projectFileNameFor(project);
  const canUseProjectsDir = typeof window.showDirectoryPicker === 'function';
  const canUseSavePicker = typeof window.showSaveFilePicker === 'function';

  let path = chooseSavePath({
    saveAs,
    hasBoundFile: !!currentFileHandle,
    boundBaseName,
    nextBase,
    canUseProjectsDir,
    canUseSavePicker
  });

  if (path === 'overwrite') {
    if (await ensurePermission(currentFileHandle, 'readwrite')) {
      await writeToFileHandle(currentFileHandle, text);
      currentFileName = currentFileHandle.name || currentFileName || nextFileName;
      return { method: 'overwrite', fileName: currentFileName };
    }
    path = chooseSavePath({
      saveAs: false,
      hasBoundFile: false,
      boundBaseName: null,
      nextBase,
      canUseProjectsDir,
      canUseSavePicker
    });
  }

  if (path === 'projects-dir') {
    const dir = await ensureProjectsDir({ promptIfMissing: true });
    if (dir) {
      const fileHandle = await dir.getFileHandle(nextFileName, { create: true });
      await writeToFileHandle(fileHandle, text);
      const wasRename = boundBaseName != null && boundBaseName !== nextBase;
      currentFileHandle = fileHandle;
      currentFileName = nextFileName;
      boundBaseName = nextBase;
      return {
        method: wasRename ? 'rename-save' : 'projects-dir',
        fileName: nextFileName,
        renamed: wasRename
      };
    }
    path = canUseSavePicker ? 'save-picker' : 'download';
  }

  if (path === 'save-picker') {
    try {
      return await writeViaSavePicker(text, nextFileName);
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      console.warn('save picker failed, falling back to download', err);
    }
  }

  return downloadFallback(project);
}

/** Save As — pick a new bound `.nodepad` file. */
export async function saveProjectAsToDisk(project) {
  return saveProjectToDisk(project, { saveAs: true });
}

/**
 * Open a project file. Starts in the remembered projects directory when possible.
 * Binds the chosen file so later Save overwrites it.
 */
export async function loadProjectFromDisk() {
  // Prefer File System Access open (with startIn)
  if (typeof window.showOpenFilePicker === 'function') {
    // Refresh permission on remembered dir so startIn works
    if (projectsDirHandle) {
      await ensurePermission(projectsDirHandle, 'readwrite');
    } else {
      // Soft prompt: try to restore/pick dir without blocking open
      try {
        const stored = await idbGet(IDB_KEY_DIR);
        if (stored && (await ensurePermission(stored, 'readwrite'))) {
          projectsDirHandle = stored;
        }
      } catch {
        /* ignore */
      }
    }

    const opts = {
      types: projectOpenFileTypes(),
      multiple: false,
      excludeAcceptAllOption: false
    };
    if (projectsDirHandle) opts.startIn = projectsDirHandle;
    else opts.startIn = 'documents';

    try {
      const [handle] = await window.showOpenFilePicker(opts);
      if (!(await ensurePermission(handle, 'readwrite'))) {
        // Still try to read; write may prompt later
      }
      const file = await handle.getFile();
      const text = await file.text();
      const project = loadProject(text);

      currentFileHandle = handle;
      currentFileName = handle.name || file.name;
      boundBaseName = sanitizeFileBase(
        stripProjectFileExtension(currentFileName || 'untitled')
      );

      // Align project display name with file if still default
      if (!project.name || project.name === 'untitled') {
        project.name = boundBaseName;
      }

      return project;
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      throw err;
    }
  }

  // Fallback: classic file input (cannot start in projects/)
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = projectOpenInputAccept();
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) {
        reject(new Error('No file selected'));
        return;
      }
      try {
        const text = await file.text();
        const project = loadProject(text);
        clearFileBinding(); // cannot bind without a handle
        currentFileName = file.name;
        boundBaseName = sanitizeFileBase(stripProjectFileExtension(file.name));
        if (!project.name || project.name === 'untitled') {
          project.name = boundBaseName;
        }
        resolve(project);
      } catch (err) {
        reject(err);
      }
    });
    input.click();
  });
}

/** Persist the current bound handle so Recents can reopen it without a picker. */
export async function persistBoundFileAsRecent() {
  if (!currentFileHandle || !currentFileName) return;
  const map = (await idbGet(IDB_KEY_RECENTS)) || {};
  map[currentFileName] = currentFileHandle;
  await idbSet(IDB_KEY_RECENTS, map);
}

/**
 * Reopen a recent project by stored handle, else the remembered projects folder.
 * @param {string} path file name stored on the recent entry
 */
export async function loadRecentProject(path) {
  const key = String(path || '').trim();
  if (!key) {
    const err = new Error('Recent file is not available');
    err.code = 'recent-unavailable';
    throw err;
  }

  let handle = null;
  const map = (await idbGet(IDB_KEY_RECENTS)) || {};
  if (map[key] && (await ensurePermission(map[key], 'readwrite'))) {
    handle = map[key];
  }
  if (!handle && projectsDirHandle && (await ensurePermission(projectsDirHandle, 'readwrite'))) {
    try {
      handle = await projectsDirHandle.getFileHandle(key);
    } catch {
      handle = null;
    }
  }
  if (!handle) {
    const err = new Error('Recent file is not available');
    err.code = 'recent-unavailable';
    throw err;
  }

  const file = await handle.getFile();
  const text = await file.text();
  const project = loadProject(text);
  currentFileHandle = handle;
  currentFileName = handle.name || file.name || key;
  boundBaseName = sanitizeFileBase(
    stripProjectFileExtension(currentFileName || 'untitled')
  );
  if (!project.name || project.name === 'untitled') {
    project.name = boundBaseName;
  }
  return project;
}

/**
 * Call when the user renames the project in the tab.
 * Does not write disk until Save; only tracks whether next save is rename vs overwrite.
 * (boundBaseName stays until save so we can detect rename.)
 */
export function noteProjectRenamed(newName) {
  // No-op for binding; saveProjectToDisk compares sanitize(name) to boundBaseName
  return sanitizeFileBase(newName);
}
