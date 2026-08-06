/**
 * Keyboard shortcuts
 *
 * Note: Ctrl/Cmd+Enter while editing is handled in nodeView applyEditable
 * (same path as Escape). Editable fields stopPropagation on keydown, so a
 * document listener never sees that chord while typing.
 */

import {
  undo,
  stopEditing,
  getEditing
} from '../session/store.js';
import {
  doDeleteSelected,
  doDuplicateSelected
} from '../session/graphCommands.js';
import { toggleCodeView } from '../session/documentCommands.js';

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

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (doDuplicateSelected()) onRender();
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
