/**
 * Disk save trust — distinct from localStorage autosave.
 *
 * Tracks whether the live project matches the last successful **disk** Save
 * (or has never been saved to a project file). Pure state machine; no DOM.
 */

/**
 * @typedef {{
 *   dirty: boolean,
 *   hasDiskSave: boolean,
 *   saveFailed: boolean,
 *   fileName: string|null
 * }} DiskStatus
 */

/**
 * @typedef {{ text: string, tone: 'muted'|'ok'|'warn'|'error' }} DiskStatusLabel
 */

/**
 * @param {Partial<DiskStatus>} [initial]
 */
export function createDiskStatusTracker(initial = {}) {
  /** @type {DiskStatus} */
  let state = {
    dirty: initial.dirty ?? false,
    hasDiskSave: initial.hasDiskSave ?? false,
    saveFailed: initial.saveFailed ?? false,
    fileName: initial.fileName ?? null
  };

  return {
    /** @returns {DiskStatus} */
    get() {
      return {
        dirty: state.dirty,
        hasDiskSave: state.hasDiskSave,
        saveFailed: state.saveFailed,
        fileName: state.fileName
      };
    },

    /** Live project changed relative to last disk save. */
    markDirty() {
      state = { ...state, dirty: true };
    },

    /**
     * Successful disk Save (in-place, picker, or download fallback).
     * @param {string} [fileName]
     */
    markSaved(fileName) {
      state = {
        dirty: false,
        hasDiskSave: true,
        saveFailed: false,
        fileName: fileName != null && fileName !== '' ? fileName : state.fileName
      };
    },

    /** Save attempted but failed (not user cancel). */
    markSaveFailed() {
      state = { ...state, dirty: true, saveFailed: true };
    },

    /** New project — no project file on disk for this session. */
    resetForNew() {
      state = {
        dirty: false,
        hasDiskSave: false,
        saveFailed: false,
        fileName: null
      };
    },

    /**
     * Opened a project file from disk — clean until next edit.
     * @param {string} [fileName]
     */
    resetForOpen(fileName) {
      state = {
        dirty: false,
        hasDiskSave: true,
        saveFailed: false,
        fileName: fileName || null
      };
    },

    /**
     * Restored localStorage autosave — not a disk file.
     * Treat as needing a real Save for disk trust.
     */
    resetForAutosaveRestore() {
      state = {
        dirty: true,
        hasDiskSave: false,
        saveFailed: false,
        fileName: null
      };
    }
  };
}

/**
 * User-facing label for disk trust chrome (not autosave).
 * @param {DiskStatus} status
 * @returns {DiskStatusLabel}
 */
export function describeDiskStatus(status) {
  if (status.saveFailed) {
    return { text: 'Save failed — try again', tone: 'error' };
  }
  if (!status.hasDiskSave) {
    return { text: 'Not saved to a file', tone: 'muted' };
  }
  if (status.dirty) {
    return { text: 'Unsaved changes', tone: 'warn' };
  }
  return {
    text: status.fileName ? `Saved ${status.fileName}` : 'Saved',
    tone: 'ok'
  };
}

/**
 * Close / navigate should prompt when the live project is dirty vs last disk Save.
 * @param {DiskStatus|null|undefined} status
 */
export function shouldPromptUnload(status) {
  return !!(status && status.dirty);
}
