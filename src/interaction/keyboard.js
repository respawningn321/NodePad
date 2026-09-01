/**
 * Keyboard shortcuts
 *
 * Note: Ctrl/Cmd+Enter while editing is handled in fieldEditing
 * (same path as Escape). Editable fields stopPropagation on keydown, so a
 * document listener never sees that chord while typing.
 */

import {
  undo,
  redo,
  stopEditing,
  getEditing,
  getSelectedIds
} from '../session/store.js';
import {
  doDeleteSelected,
  doDuplicateSelected
} from '../session/graphCommands.js';
import { toggleCodeView, togglePackageView } from '../session/documentCommands.js';
import {
  toastDuplicateResult,
  toastDeleteResult
} from '../view/toast.js';

/**
 * @param {{
 *   shell?: ReturnType<typeof import('../appShell.js').createAppShell>,
 *   onRender?: () => void,
 *   onToggleCodeView?: () => void,
 *   onTogglePackageView?: () => void,
 *   onSaveProject?: () => void|Promise<void>,
 *   onLoadProject?: () => void|Promise<void>,
 *   onShowShortcuts?: () => void,
 *   onCloseShortcuts?: () => void,
 *   isShortcutsOpen?: () => boolean,
 *   onCloseSettings?: () => void,
 *   isSettingsOpen?: () => boolean
 * }} [options]
 */
export function initKeyboard(options = {}) {
  const shell = options.shell || null;
  const onRender =
    options.onRender ||
    (() => {
      if (shell) shell.render();
    });
  const onToggleCodeView =
    options.onToggleCodeView ||
    (() => {
      if (shell) shell.toggleCodeView();
    });
  const onTogglePackageView = options.onTogglePackageView || null;
  const onSaveProject = options.onSaveProject || null;
  const onLoadProject = options.onLoadProject || null;
  const onShowShortcuts = options.onShowShortcuts || null;
  const onCloseShortcuts = options.onCloseShortcuts || null;
  const isShortcutsOpen = options.isShortcutsOpen || (() => false);
  const onCloseSettings = options.onCloseSettings || null;
  const isSettingsOpen = options.isSettingsOpen || (() => false);

  document.addEventListener('keydown', (e) => {
    // Escape: close overlays, menus, or leave edit
    if (e.key === 'Escape') {
      if (isSettingsOpen()) {
        if (onCloseSettings) onCloseSettings();
        return;
      }
      if (isShortcutsOpen()) {
        if (onCloseShortcuts) onCloseShortcuts();
        return;
      }
      if (shell) shell.hideMenus();
      if (getEditing()) {
        stopEditing();
        onRender();
      }
      return;
    }

    if (isEditingText(e.target)) return;

    // Ctrl/Cmd+/ — shortcuts list (also works while panel open to toggle)
    if (
      (e.metaKey || e.ctrlKey) &&
      (e.key === '/' || e.key === '?')
    ) {
      e.preventDefault();
      if (onShowShortcuts) onShowShortcuts();
      return;
    }

    // While an overlay is open, ignore other action chords (except Escape above)
    if (isShortcutsOpen() || isSettingsOpen()) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const count = getSelectedIds().length;
      const ok = doDeleteSelected();
      toastDeleteResult(ok, count, {
        detachedPlans: doDeleteSelected._lastDetachedPlans || 0
      });
      if (ok) onRender();
      return;
    }

    // Shift+Ctrl/Cmd+D — avoid bare Ctrl+D (browser bookmark chord)
    if (
      (e.metaKey || e.ctrlKey) &&
      e.shiftKey &&
      e.key.toLowerCase() === 'd'
    ) {
      e.preventDefault();
      const copies = doDuplicateSelected();
      toastDuplicateResult(copies);
      if (copies) onRender();
      return;
    }

    // Save: Ctrl/Cmd+S
    if (
      (e.metaKey || e.ctrlKey) &&
      !e.shiftKey &&
      e.key.toLowerCase() === 's'
    ) {
      e.preventDefault();
      if (onSaveProject) onSaveProject();
      return;
    }

    // Open: Ctrl/Cmd+O
    if (
      (e.metaKey || e.ctrlKey) &&
      !e.shiftKey &&
      e.key.toLowerCase() === 'o'
    ) {
      e.preventDefault();
      if (onLoadProject) onLoadProject();
      return;
    }

    // Redo: Ctrl/Cmd+Shift+Z or Ctrl+Y (Windows/common)
    if (
      (e.metaKey || e.ctrlKey) &&
      ((e.key.toLowerCase() === 'z' && e.shiftKey) ||
        e.key.toLowerCase() === 'y')
    ) {
      e.preventDefault();
      if (redo()) onRender();
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      if (undo()) onRender();
      return;
    }

    if (
      (e.metaKey || e.ctrlKey) &&
      e.shiftKey &&
      e.key.toLowerCase() === 'e'
    ) {
      e.preventDefault();
      togglePackageView();
      if (onTogglePackageView) onTogglePackageView();
      return;
    }

    if (
      (e.metaKey || e.ctrlKey) &&
      !e.shiftKey &&
      e.key.toLowerCase() === 'e'
    ) {
      e.preventDefault();
      toggleCodeView();
      onToggleCodeView();
    }
  });
}

function isEditingText(target) {
  if (!target) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.closest?.('[contenteditable="true"]')) return true;
  return false;
}
