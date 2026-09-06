/**
 * Field editing — contenteditable plain text, Enter/Tab policy, Mod+Enter create-next.
 *
 * Owns extraction of model text from DOM fields and the keydown policy for
 * title/body while in edit mode. Shell and structure chrome call into this
 * module; they do not re-encode Enter/Tab/create-next rules.
 *
 * Canvas shortcuts (Delete, etc.) are blocked via stopPropagation in applyFieldEditable.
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

/**
 * @param {{ metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, key?: string, code?: string, keyCode?: number, which?: number }} e
 */
export function isEnterKey(e) {
  return (
    !!e &&
    (e.key === 'Enter' ||
      e.code === 'Enter' ||
      e.code === 'NumpadEnter' ||
      e.keyCode === 13 ||
      e.which === 13)
  );
}

/**
 * Classify a keydown while the caret is in a node title/body field.
 * Extends chord classification (Mod+Enter create-next, Escape stop-edit) with
 * body Enter→newline, Code comment title Enter→newline, and Tab field switching.
 *
 * @param {{ metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, key?: string, code?: string, keyCode?: number, which?: number }} e
 * @param {{ field?: 'title' | 'body', commentTitle?: boolean }} [ctx]
 * @returns {{
 *   type: 'create-next' | 'stop-edit' | 'insert-newline' | 'focus-body' | 'focus-title' | 'block-tab' | 'none',
 *   preventDefault: boolean
 * }}
 */
export function classifyFieldKeydown(e, ctx = {}) {
  const chord = classifyEditKeydown(e);
  if (chord.type !== 'none') return chord;

  const field = ctx.field === 'title' ? 'title' : 'body';

  // Body Enter → real `\n` (not `<br>`). Required for list contentTypes:
  // Document View splits body by newline into bullet/numbered items.
  // Code comment titles: Enter grows a block comment or a new comment line.
  if (
    (field === 'body' || (field === 'title' && ctx.commentTitle)) &&
    isEnterKey(e) &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey
  ) {
    return { type: 'insert-newline', preventDefault: true };
  }

  // Tab: title/note → body; Shift+Tab: body → title/note
  if (e && e.key === 'Tab') {
    if (!e.shiftKey && field === 'title') {
      return { type: 'focus-body', preventDefault: true };
    }
    if (e.shiftKey && field === 'body') {
      return { type: 'focus-title', preventDefault: true };
    }
    // Tab in body (no shift): stay in body so focus doesn't leave the node
    if (!e.shiftKey && field === 'body') {
      return { type: 'block-tab', preventDefault: true };
    }
  }

  return { type: 'none', preventDefault: false };
}

/**
 * Detect field kind from the contenteditable element classes.
 * @param {HTMLElement|null|undefined} el
 * @returns {'title' | 'body'}
 */
export function fieldKindFromElement(el) {
  if (!el || !el.classList) return 'body';
  if (
    el.classList.contains('node-title') ||
    el.classList.contains('head-title-edit')
  ) {
    return 'title';
  }
  return 'body';
}

/**
 * Normalize line endings to `\n`.
 * @param {string} s
 */
export function normalizeNewlines(s) {
  return String(s).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Read plain text from a contenteditable field, preserving real line breaks.
 *
 * Prefer `textContent` when the field is pure text (our Enter path inserts a
 * real `\n` character). Do **not** use `innerText` — browsers often append a
 * trailing `\n` for block-ish hosts, which showed up as phantom empty list
 * rows in Document View until the user typed again.
 *
 * When paste/legacy content has `<br>` / line `<div>`s, convert those to `\n`
 * via a clone so multi-line list bodies still split correctly.
 *
 * @param {HTMLElement|null|undefined} el
 * @returns {string}
 */
export function getEditablePlainText(el) {
  if (!el) return '';

  // Normal typing path: only text nodes (newlines are real `\n` chars).
  if (!el.querySelector?.('br, div, p, li')) {
    return normalizeNewlines(el.textContent || '');
  }

  // Structural breaks (paste / older sessions) → plain text with `\n`
  try {
    const clone = el.cloneNode(true);
    for (const br of clone.querySelectorAll('br')) {
      br.replaceWith(document.createTextNode('\n'));
    }
    // Contenteditable line boxes: ensure a newline *between* blocks, not after
    // the last one (avoids a trailing empty list item).
    const blocks = clone.querySelectorAll('div, p, li');
    for (const block of blocks) {
      if (block.nextSibling) {
        block.after(document.createTextNode('\n'));
      }
    }
    return normalizeNewlines(clone.textContent || '');
  } catch {
    return normalizeNewlines(el.textContent || '');
  }
}

/**
 * Insert a line break at the caret.
 *
 * Chromium: insertText('\\n') is a no-op in inline slots, and a raw '\\n'
 * text node leaves the caret *before* a trailing break, so the next character
 * glues onto the previous word (`hello` + Enter + `world` → `helloworld`).
 * insertLineBreak places the caret on the new line.
 *
 * @param {HTMLElement} el
 */
export function insertPlainNewline(el) {
  if (!el) return;
  el.focus();
  if (
    typeof document !== 'undefined' &&
    typeof document.execCommand === 'function'
  ) {
    if (document.execCommand('insertLineBreak')) return;
  }
  const sel = typeof window !== 'undefined' ? window.getSelection() : null;
  if (
    sel &&
    sel.rangeCount > 0 &&
    sel.anchorNode &&
    (el === sel.anchorNode || el.contains(sel.anchorNode))
  ) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const br = document.createElement('br');
    range.insertNode(br);
    range.setStartAfter(br);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    return;
  }
  el.appendChild(document.createElement('br'));
}

export function placeCaretAtEnd(el) {
  el.focus();
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

export function getCaretOffset(el) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return 0;
  const range = sel.getRangeAt(0);
  const pre = range.cloneRange();
  pre.selectNodeContents(el);
  pre.setEnd(range.endContainer, range.endOffset);
  return pre.toString().length;
}

export function setCaretOffset(el, offset) {
  const sel = window.getSelection();
  if (!sel) return;
  let remaining = offset;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (node.length >= remaining) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    remaining -= node.length;
  }
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * Wire contenteditable + field key policy on a title/body element.
 *
 * @param {HTMLElement} el
 * @param {boolean} isEditing
 * @param {() => void} onInput
 * @param {{
 *   onCreateNext?: (nodeId: string) => void,
 *   onStopEdit?: () => void
 * }} [actions]
 */
export function applyFieldEditable(el, isEditing, onInput, actions = {}) {
  if (isEditing) {
    el.contentEditable = 'true';
    el.classList.add('editable');
    el.addEventListener('input', onInput);
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('keydown', (e) => {
      // Keep canvas shortcuts (Delete, etc.) from firing while typing.
      // Document listeners never see these events — field-local chords only.
      e.stopPropagation();

      const field = fieldKindFromElement(el);
      const action = classifyFieldKeydown(e, { field });

      if (action.type === 'create-next') {
        if (action.preventDefault) e.preventDefault();
        const nodeId = el.closest('[data-node-id]')?.dataset?.nodeId;
        if (nodeId && typeof actions.onCreateNext === 'function') {
          actions.onCreateNext(nodeId);
        }
        return;
      }
      if (action.type === 'stop-edit') {
        if (action.preventDefault) e.preventDefault();
        if (typeof actions.onStopEdit === 'function') actions.onStopEdit();
        return;
      }
      if (action.type === 'insert-newline') {
        e.preventDefault();
        insertPlainNewline(el);
        onInput();
        return;
      }

      if (action.type === 'focus-body' || action.type === 'focus-title' || action.type === 'block-tab') {
        if (action.preventDefault) e.preventDefault();
        const nodeEl = el.closest('.node');
        if (!nodeEl) return;

        if (action.type === 'focus-body') {
          const body = nodeEl.querySelector('.node-body.editable');
          if (body) placeCaretAtEnd(body);
          return;
        }
        if (action.type === 'focus-title') {
          const title =
            nodeEl.querySelector('.node-title.editable') ||
            nodeEl.querySelector('.head-title-edit.editable');
          if (title) placeCaretAtEnd(title);
        }
        return;
      }
    });
  } else {
    el.contentEditable = 'false';
    el.classList.remove('editable');
    // Select/drag friendly cursor
    el.style.cursor = 'default';
    el.style.userSelect = 'none';
  }
}
