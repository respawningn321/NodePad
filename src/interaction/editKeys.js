/**
 * Edit-mode key classification (ticket 4.15).
 *
 * Node contenteditables call stopPropagation on every keydown, so document
 * shortcut handlers never see chords while typing. Decisions for field-local
 * shortcuts live here so they can be tested without a browser DOM.
 */

/**
 * Ctrl/Cmd+Enter — tolerate key/code/keyCode variants across browsers.
 * Alt+Enter is excluded (not the v0.1 create-next chord).
 * @param {{ metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, key?: string, code?: string, keyCode?: number, which?: number }} e
 */
export function isModEnter(e) {
  if (!e) return false;
  if (!(e.metaKey || e.ctrlKey)) return false;
  if (e.altKey) return false;
  return (
    e.key === 'Enter' ||
    e.code === 'Enter' ||
    e.code === 'NumpadEnter' ||
    e.keyCode === 13 ||
    e.which === 13
  );
}

/**
 * Classify a keydown while the caret is in a node title/body field.
 * @param {{ metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, key?: string, code?: string, keyCode?: number, which?: number }} e
 * @returns {{ type: 'create-next' | 'stop-edit' | 'none', preventDefault: boolean }}
 */
export function classifyEditKeydown(e) {
  if (isModEnter(e)) {
    return { type: 'create-next', preventDefault: true };
  }
  if (e && e.key === 'Escape') {
    return { type: 'stop-edit', preventDefault: true };
  }
  return { type: 'none', preventDefault: false };
}
