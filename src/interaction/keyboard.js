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

  // Capture phase: node contenteditables call stopPropagation() on keydown, so a
  // bubble-phase document listener never sees Ctrl/Cmd+Enter while typing.
  document.addEventListener(
    'keydown',
    (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key !== 'Enter' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;

      const editingId = resolveEditingNodeId(e.target);
      if (!editingId) return; // not editing → no-op for this feature

      e.preventDefault();
      e.stopPropagation();
      const result = doCreateNextConnectedNode(editingId);
      if (result.ok) {
        onRender();
      } else if (result.reason) {
        showToast(result.reason);
      }
    },
    true
  );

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

/**
 * Prefer store edit id; fall back to the focused contenteditable's node so a
 * brief state/DOM mismatch still creates from the field the user is typing in.
 */
function resolveEditingNodeId(target) {
  const fromState = getEditing();
  if (fromState) return fromState;
  if (!isEditingText(target)) return null;
  return target?.closest?.('[data-node-id]')?.dataset?.nodeId || null;
}

function isEditingText(target) {
  if (!target) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.closest?.('[contenteditable="true"]')) return true;
  return false;
}
