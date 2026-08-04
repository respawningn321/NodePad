/**
 * Keyboard shortcuts
 */

import {
  doDeleteSelected,
  doDuplicateSelected,
  doCreateNextConnectedNode,
  undo,
  toggleCodeView,
  stopEditing,
  getEditing
} from '../state.js';
import { showToast } from '../view/toast.js';

export function initKeyboard(callbacks = {}) {
  const onRender = callbacks.onRender || (() => window._onRender && window._onRender());
  const onToggleCodeView = callbacks.onToggleCodeView || (() => window._onToggleCodeView && window._onToggleCodeView());

  document.addEventListener('keydown', (e) => {
    // Escape always exits edit mode / menus
    if (e.key === 'Escape') {
      if (window._hideContextMenus) window._hideContextMenus();
      if (getEditing()) {
        stopEditing();
        onRender();
      }
      return;
    }

    // Ctrl/Cmd+Enter while editing → create next connected node (ticket 4.15).
    // Must run before the isEditingText bail-out so bare Enter still inserts newlines.
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      const editingId = getEditing();
      if (editingId) {
        e.preventDefault();
        const result = doCreateNextConnectedNode(editingId);
        if (result.ok) {
          onRender();
        } else if (result.reason) {
          showToast(result.reason);
        }
      }
      // Not editing: no-op for this feature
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
