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
  getEditing
} from '../session/store.js';
import {
  doDeleteSelected,
  doDuplicateSelected
} from '../session/graphCommands.js';
import { toggleCodeView } from '../session/documentCommands.js';
import { toastDuplicateResult } from '../view/toast.js';

/**
 * @param {{
 *   shell?: ReturnType<typeof import('../appShell.js').createAppShell>,
 *   onRender?: () => void,
 *   onToggleCodeView?: () => void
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

  document.addEventListener('keydown', (e) => {
    // Escape always exits edit mode / menus
    if (e.key === 'Escape') {
      if (shell) shell.hideMenus();
      if (getEditing()) {
        stopEditing();
        onRender();
      }
      return;
    }

    if (isEditingText(e.target)) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (doDeleteSelected()) onRender();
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

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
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
