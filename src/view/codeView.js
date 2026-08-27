/**
 * Side panel — Document View and Package View share one chrome.
 * (Module / CSS ids keep codeView* names for internal compatibility.)
 *
 * Ticket 4.4: live JSON/YAML validity badge in the header (informational only).
 * 0.2.2: Package View preview + Copy; no Send / Accept.
 */

import { assemble, normalizeDocumentType } from '../model/assembler.js';
import { getNode } from '../model/hierarchy.js';
import {
  validateAssembledOutput,
  explainValidationResult
} from '../model/validateOutput.js';
import { previewPackage } from '../model/packageText.js';
import {
  buildDocumentSlots,
  isWritableSegment
} from '../model/documentSlots.js';
import {
  getSidePanel,
  SIDE_PANEL_HIDDEN,
  SIDE_PANEL_DOCUMENT,
  SIDE_PANEL_PACKAGE
} from '../model/project.js';
import { showToast } from './toast.js';
import {
  classifyFieldKeydown,
  getEditablePlainText,
  getCaretOffset,
  setCaretOffset,
  insertPlainNewline
} from './fieldEditing.js';
import {
  commentWrappers,
  commentGutter
} from '../model/translators/code.js';

let panelEl = null;
let codeEl = null;
let headingEl = null;
let tabStripEl = null;
let documentActionsEl = null;
let packageActionsEl = null;
/** @type {HTMLElement|null} */
let validationBadgeEl = null;
/** Last human explanation for invalid JSON/YAML (click-to-toast). */
let lastValidationExplanation = '';
let open = false;
/** @type {'document'|'package'} */
let panelMode = SIDE_PANEL_DOCUMENT;
let onSelectTab = null;
let onCloseTab = null;
let onExportDocument = null;
let onCopyDocument = null;
let onCopyPackage = null;
let onSlotChange = null;
/** Debounce Document View slot writes while typing. */
const SLOT_WRITE_DEBOUNCE_MS = 120;
let slotWriteTimer = null;
let slotWriteEl = null;

const EMPTY_DOCUMENT_PLACEHOLDER =
  '// No active path.\n// Right-click empty canvas → New Head / New File, then connect nodes below it.';

/** Create panel and return it for mounting into the shell */
export function initCodeView(options = {}) {
  onSelectTab = options.onSelectTab || null;
  onCloseTab = options.onCloseTab || null;
  onExportDocument = options.onExportDocument || null;
  onCopyDocument = options.onCopyDocument || null;
  onCopyPackage = options.onCopyPackage || null;
  onSlotChange = options.onSlotChange || null;

  panelEl = document.createElement('div');
  panelEl.className = 'code-view-panel';
  panelEl.style.display = 'none';

  const header = document.createElement('div');
  header.className = 'code-view-header';

  const titleRow = document.createElement('div');
  titleRow.className = 'code-view-header-left';

  headingEl = document.createElement('span');
  headingEl.className = 'code-view-heading';
  headingEl.textContent = 'Document View';
  titleRow.appendChild(headingEl);

  validationBadgeEl = document.createElement('span');
  validationBadgeEl.className = 'code-view-validation';
  validationBadgeEl.hidden = true;
  validationBadgeEl.setAttribute('role', 'status');
  validationBadgeEl.setAttribute('aria-live', 'polite');
  validationBadgeEl.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (lastValidationExplanation) {
      showToast(lastValidationExplanation, 4200);
    }
  });
  titleRow.appendChild(validationBadgeEl);

  header.appendChild(titleRow);

  // Actions wrap under the title when the panel is narrow (no overlap/clip)
  documentActionsEl = document.createElement('div');
  documentActionsEl.className = 'code-view-header-actions code-view-document-actions';
  const settings = documentActionsEl;

  // Copy / export assembled document (leave-app) — distinct from Save project
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'ui-btn code-view-export-btn';
  copyBtn.id = 'btn-copy-document';
  copyBtn.innerHTML =
    '<span class="code-view-btn-full">Copy document</span>' +
    '<span class="code-view-btn-short">Copy</span>';
  copyBtn.title =
    'Copy the full assembled Document View text as plain text (selection copy still works in the panel)';
  copyBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onCopyDocument) onCopyDocument();
  });
  settings.appendChild(copyBtn);

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'ui-btn code-view-export-btn';
  exportBtn.id = 'btn-export-document';
  exportBtn.innerHTML =
    '<span class="code-view-btn-full">Export document</span>' +
    '<span class="code-view-btn-short">Export</span>';
  exportBtn.title =
    'Download the assembled Document View for the Active Head (not the project graph)';
  exportBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onExportDocument) onExportDocument();
  });
  settings.appendChild(exportBtn);

  header.appendChild(settings);

  packageActionsEl = document.createElement('div');
  packageActionsEl.className = 'code-view-header-actions code-view-package-actions';

  const copyPackageBtn = document.createElement('button');
  copyPackageBtn.type = 'button';
  copyPackageBtn.className = 'ui-btn code-view-export-btn';
  copyPackageBtn.id = 'btn-copy-package';
  copyPackageBtn.innerHTML =
    '<span class="code-view-btn-full">Copy package</span>' +
    '<span class="code-view-btn-short">Copy</span>';
  copyPackageBtn.title =
    'Copy the full Package preview as plain text (same string as Copy package on the canvas)';
  copyPackageBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (onCopyPackage) onCopyPackage();
  });
  packageActionsEl.appendChild(copyPackageBtn);
  header.appendChild(packageActionsEl);

  panelEl.appendChild(header);

  // Browser-style tab strip for open Heads
  tabStripEl = document.createElement('div');
  tabStripEl.className = 'code-view-tabs';
  tabStripEl.setAttribute('role', 'tablist');
  panelEl.appendChild(tabStripEl);

  codeEl = document.createElement('pre');
  codeEl.className = 'code-view-content';
  panelEl.appendChild(codeEl);

  // Left-edge resizer
  const resizer = document.createElement('div');
  resizer.className = 'code-view-resizer';
  resizer.style.cssText = `
    position: absolute;
    top: 0;
    left: 0;
    width: 5px;
    height: 100%;
    cursor: col-resize;
    z-index: 10;
  `;
  panelEl.style.position = 'relative';

  resizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = panelEl.offsetWidth;

    function onMove(ev) {
      const dx = startX - ev.clientX;
      const minW = 240;
      const maxW = Math.min(window.innerWidth * 0.7, window.innerWidth - 80);
      panelEl.style.width =
        Math.max(minW, Math.min(maxW, startWidth + dx)) + 'px';
      syncPanelWidthClass();
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      syncPanelWidthClass();
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  panelEl.appendChild(resizer);

  // Compact vs full action labels based on panel width
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncPanelWidthClass());
    ro.observe(panelEl);
  }
  syncPanelWidthClass();

  return panelEl;
}

/** Toggle full vs short Copy/Export labels when the panel is narrow. */
function syncPanelWidthClass() {
  if (!panelEl) return;
  // Wide enough for full "Copy document" / "Export document"
  const wide = panelEl.offsetWidth >= 420;
  panelEl.classList.toggle('code-view-panel--wide', wide);
}

function tabLabelForHead(node) {
  if (!node) return 'Head';
  const t = (node.title || '').trim();
  return t || 'untitled';
}

function renderTabs(project) {
  if (!tabStripEl) return;
  tabStripEl.innerHTML = '';

  const openIds = Array.isArray(project.openTabIds) ? project.openTabIds : [];
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));

  if (openIds.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'code-view-tabs-empty';
    empty.textContent = 'No open files — create a Head or set one active';
    empty.title = empty.textContent;
    tabStripEl.appendChild(empty);
    return;
  }

  for (const id of openIds) {
    const node = nodeMap.get(id);
    if (!node || !node.isHead) continue;

    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'code-view-tab';
    tab.setAttribute('role', 'tab');
    tab.dataset.headId = id;
    if (project.activeHeadId === id) {
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
    } else {
      tab.setAttribute('aria-selected', 'false');
    }

    const label = document.createElement('span');
    label.className = 'code-view-tab-label';
    label.textContent = tabLabelForHead(node);
    label.title = tabLabelForHead(node);
    tab.appendChild(label);

    const closeBtn = document.createElement('span');
    closeBtn.className = 'code-view-tab-close';
    closeBtn.textContent = '×';
    closeBtn.title = 'Close tab (Head stays on canvas)';
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (onCloseTab) onCloseTab(id);
    });
    tab.appendChild(closeBtn);

    tab.addEventListener('click', (e) => {
      e.preventDefault();
      if (e.target === closeBtn) return;
      if (onSelectTab) onSelectTab(id);
    });

    tabStripEl.appendChild(tab);
  }
}

function applyModeChrome(mode) {
  const isDocument = mode === SIDE_PANEL_DOCUMENT;
  const isPackage = mode === SIDE_PANEL_PACKAGE;
  if (headingEl) {
    headingEl.textContent = isPackage ? 'Package View' : 'Document View';
  }
  if (panelEl) {
    panelEl.classList.toggle('code-view-panel--document', isDocument);
    panelEl.classList.toggle('code-view-panel--package', isPackage);
  }
  if (validationBadgeEl && !isDocument) {
    lastValidationExplanation = '';
    validationBadgeEl.hidden = true;
  }

  const docBtn = document.getElementById('toggle-code-view');
  if (docBtn) docBtn.classList.toggle('active', isDocument);
  const pkgBtn = document.getElementById('toggle-package-view');
  if (pkgBtn) pkgBtn.classList.toggle('active', isPackage);
}

/**
 * Show Document View, Package View, or hide the shared side panel.
 * @param {'hidden'|'document'|'package'|boolean} mode
 */
export function showSidePanel(mode) {
  if (!panelEl) return;
  const next =
    mode === true
      ? SIDE_PANEL_DOCUMENT
      : mode === false
        ? SIDE_PANEL_HIDDEN
        : mode === SIDE_PANEL_DOCUMENT || mode === SIDE_PANEL_PACKAGE
          ? mode
          : SIDE_PANEL_HIDDEN;
  open = next !== SIDE_PANEL_HIDDEN;
  if (next !== SIDE_PANEL_HIDDEN) panelMode = next;
  panelEl.style.display = open ? 'flex' : 'none';
  applyModeChrome(open ? panelMode : SIDE_PANEL_HIDDEN);
  if (open) {
    requestAnimationFrame(() => syncPanelWidthClass());
  }
}

/** Show or hide the Document View panel (boolean → document / hidden). */
export function showCodeView(show) {
  showSidePanel(show ? SIDE_PANEL_DOCUMENT : SIDE_PANEL_HIDDEN);
}

export function isCodeViewOpen() {
  return open && panelMode === SIDE_PANEL_DOCUMENT;
}

export function isSidePanelOpen() {
  return open;
}

function isDocumentSlotFocused() {
  if (!codeEl || typeof document === 'undefined') return false;
  const el = document.activeElement;
  return !!(el && codeEl.contains(el) && el.classList?.contains('dv-slot'));
}

function clearSlotWriteTimer() {
  if (slotWriteTimer) {
    clearTimeout(slotWriteTimer);
    slotWriteTimer = null;
  }
  slotWriteEl = null;
}

function emitSlotWrite(el) {
  if (!onSlotChange || !el) return;
  const nodeId = el.dataset.nodeId;
  const field = el.dataset.field;
  if (!nodeId || (field !== 'title' && field !== 'content')) return;
  onSlotChange(nodeId, field, getEditablePlainText(el));
}

function flushSlotWrite(el) {
  clearSlotWriteTimer();
  emitSlotWrite(el);
}

function scheduleSlotWrite(el) {
  slotWriteEl = el;
  if (slotWriteTimer) clearTimeout(slotWriteTimer);
  slotWriteTimer = setTimeout(() => {
    const target = slotWriteEl;
    slotWriteTimer = null;
    slotWriteEl = null;
    emitSlotWrite(target);
  }, SLOT_WRITE_DEBOUNCE_MS);
}

function onSlotKeydown(e) {
  // Keep canvas shortcuts (Delete, create-next, etc.) off the slot editor.
  e.stopPropagation();
  const field = e.currentTarget.dataset.field === 'title' ? 'title' : 'body';
  const action = classifyFieldKeydown(e, {
    field,
    commentTitle: !!e.currentTarget.dataset.commentLang
  });
  if (action.type === 'create-next') {
    e.preventDefault();
    return;
  }
  if (action.type === 'insert-newline') {
    e.preventDefault();
    insertPlainNewline(e.currentTarget);
    syncCommentChrome(e.currentTarget);
    scheduleSlotWrite(e.currentTarget);
    return;
  }
  if (action.type === 'stop-edit') {
    if (action.preventDefault) e.preventDefault();
    e.currentTarget.blur();
  }
}

function onSlotPaste(e) {
  e.preventDefault();
  e.stopPropagation();
  const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
  if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
    document.execCommand('insertText', false, text);
  }
  syncCommentChrome(e.currentTarget);
  scheduleSlotWrite(e.currentTarget);
}

function makeChromeSpan(text, role) {
  const span = document.createElement('span');
  span.className = 'dv-chrome';
  span.textContent = text;
  span.contentEditable = 'false';
  if (role) span.dataset.commentRole = role;
  return span;
}

function wrapCommentBlock(slotEl, className) {
  const parent = slotEl.parentElement;
  if (
    parent &&
    (parent.classList.contains('dv-line-comments') ||
      parent.classList.contains('dv-block-comment'))
  ) {
    parent.className = className;
    return parent;
  }
  const block = document.createElement('span');
  block.className = className;
  const prefix = slotEl.previousElementSibling;
  slotEl.before(block);
  if (prefix && prefix.classList.contains('dv-chrome')) {
    block.appendChild(prefix);
  }
  block.appendChild(slotEl);
  return block;
}

function syncCommentChrome(el) {
  const lang = el.dataset.commentLang;
  if (!lang) return;
  const text = getEditablePlainText(el);
  const caret = getCaretOffset(el);
  const wrap = commentWrappers(lang, text);
  let block = el.parentElement;

  if (wrap.linePrefix) {
    block = wrapCommentBlock(el, 'dv-line-comments');
    let prefix = block.querySelector('[data-comment-role="prefix"]');
    if (!prefix) {
      prefix = makeChromeSpan('', 'prefix');
      prefix.classList.add('dv-comment-gutter');
      el.before(prefix);
    }
    prefix.classList.add('dv-comment-gutter');
    prefix.textContent = commentGutter(wrap.linePrefix, text);
    const suffix = block.querySelector('[data-comment-role="suffix"]');
    if (suffix) suffix.remove();
    restoreSlotText(el, text, caret);
    return;
  }

  block = wrapCommentBlock(el, 'dv-block-comment');
  let prefix = block.querySelector('[data-comment-role="prefix"]');
  if (!prefix) {
    prefix = el.previousElementSibling;
  }
  if (prefix && prefix.classList.contains('dv-chrome')) {
    prefix.dataset.commentRole = 'prefix';
    prefix.classList.remove('dv-comment-gutter');
    prefix.textContent = wrap.prefix;
  }
  let suffix = block.querySelector('[data-comment-role="suffix"]');
  if (wrap.suffix) {
    if (!suffix) {
      suffix = makeChromeSpan(wrap.suffix, 'suffix');
      el.after(suffix);
    } else {
      suffix.textContent = wrap.suffix;
    }
  } else if (suffix) {
    suffix.remove();
  }
  restoreSlotText(el, text, caret);
}

function restoreSlotText(el, text, caret) {
  if (getEditablePlainText(el) === text) return;
  el.textContent = text;
  setCaretOffset(el, caret);
}

function renderSlotSegment(seg) {
  if (seg.kind === 'chrome') {
    const span = makeChromeSpan(seg.text, seg.role === 'comment-prefix' ? 'prefix' : seg.role === 'comment-suffix' ? 'suffix' : '');
    if (seg.role === 'comment-prefix') span.classList.add('dv-comment-gutter');
    return span;
  }
  if (!isWritableSegment(seg)) return null;
  const span = document.createElement('span');
  span.className = 'dv-slot dv-slot-' + seg.kind;
  span.dataset.nodeId = seg.nodeId;
  span.dataset.field = seg.field;
  if (seg.commentLang) span.dataset.commentLang = seg.commentLang;
  span.spellcheck = false;
  span.textContent = seg.text;
  span.contentEditable = 'plaintext-only';
  if (span.contentEditable !== 'plaintext-only') {
    span.contentEditable = 'true';
  }
  span.addEventListener('input', () => {
    syncCommentChrome(span);
    scheduleSlotWrite(span);
  });
  span.addEventListener('blur', () => flushSlotWrite(span));
  span.addEventListener('keydown', onSlotKeydown);
  span.addEventListener('paste', onSlotPaste);
  span.addEventListener('mousedown', ev => ev.stopPropagation());
  return span;
}

function renderCommentGroup(prefixSeg, titleSeg, suffixSeg) {
  const wrap = commentWrappers(titleSeg.commentLang, titleSeg.text);
  const titleEl = renderSlotSegment(titleSeg);
  const prefixEl = renderSlotSegment(prefixSeg);
  const block = document.createElement('span');
  if (wrap.linePrefix) {
    block.className = 'dv-line-comments';
    if (prefixEl) prefixEl.classList.add('dv-comment-gutter');
    if (prefixEl) block.appendChild(prefixEl);
    if (titleEl) block.appendChild(titleEl);
  } else {
    block.className = 'dv-block-comment';
    if (prefixEl) {
      prefixEl.classList.remove('dv-comment-gutter');
      block.appendChild(prefixEl);
    }
    if (titleEl) block.appendChild(titleEl);
    if (suffixSeg) {
      const suffixEl = renderSlotSegment(suffixSeg);
      if (suffixEl) block.appendChild(suffixEl);
    }
  }
  return block;
}

function renderDocumentSlots(project, opts) {
  const assembleOpts = opts.reachable ? { reachable: opts.reachable } : {};
  const slots = buildDocumentSlots(project, assembleOpts);
  if (!slots.length) {
    if (slotWriteEl) flushSlotWrite(slotWriteEl);
    else clearSlotWriteTimer();
    codeEl.classList.remove('code-view-slots');
    codeEl.textContent = EMPTY_DOCUMENT_PLACEHOLDER;
    return assemble(project, assembleOpts);
  }

  codeEl.classList.add('code-view-slots');
  const frag = document.createDocumentFragment();
  let i = 0;
  while (i < slots.length) {
    const seg = slots[i];
    const title = slots[i + 1];
    if (
      seg &&
      seg.kind === 'chrome' &&
      seg.role === 'comment-prefix' &&
      title &&
      title.kind === 'title' &&
      title.commentLang
    ) {
      let suffix = null;
      let used = 2;
      if (slots[i + 2] && slots[i + 2].role === 'comment-suffix') {
        suffix = slots[i + 2];
        used = 3;
      }
      frag.appendChild(renderCommentGroup(seg, title, suffix));
      i += used;
      continue;
    }
    const el = renderSlotSegment(seg);
    if (el) frag.appendChild(el);
    i += 1;
  }
  codeEl.replaceChildren(frag);
  return assemble(project, assembleOpts);
}

/**
 * Update the side panel from project.
 * @param {object} project
 * @param {{ reachable?: Set<string>, selectedId?: string|null }} [opts]
 */
export function updateCodeView(project, opts = {}) {
  if (!codeEl) return;

  const mode = getSidePanel(project);
  if (mode === SIDE_PANEL_HIDDEN && !open) return;
  showSidePanel(mode);
  if (mode === SIDE_PANEL_HIDDEN) return;

  if (mode === SIDE_PANEL_PACKAGE) {
    if (slotWriteEl) flushSlotWrite(slotWriteEl);
    else clearSlotWriteTimer();
    codeEl.classList.remove('code-view-slots');
    const preview = previewPackage(project, opts.selectedId);
    codeEl.textContent = preview.text;
    return;
  }

  renderTabs(project);

  const assembleOpts = opts.reachable ? { reachable: opts.reachable } : {};
  if (isDocumentSlotFocused()) {
    updateValidationBadge(project, assemble(project, assembleOpts));
    return;
  }

  const code = renderDocumentSlots(project, opts);
  updateValidationBadge(project, code);
}

/**
 * Live JSON/YAML validity indicator (ticket 4.4).
 * Hidden for plain/markdown. Never blocks editing; informational only.
 *
 * @param {object} project
 * @param {string} code assembled text (may be empty)
 */
function updateValidationBadge(project, code) {
  if (!validationBadgeEl) return;

  const head = project.activeHeadId
    ? getNode(project, project.activeHeadId)
    : null;
  const docType = normalizeDocumentType(head?.documentType);
  const result = validateAssembledOutput(code || '', docType);
  const explained = explainValidationResult(result);

  if (!explained.visible) {
    lastValidationExplanation = '';
    validationBadgeEl.hidden = true;
    validationBadgeEl.replaceChildren();
    validationBadgeEl.className = 'code-view-validation';
    validationBadgeEl.removeAttribute('title');
    validationBadgeEl.removeAttribute('aria-label');
    validationBadgeEl.classList.remove('code-view-validation--clickable');
    return;
  }

  lastValidationExplanation = explained.ok
    ? ''
    : explained.explanation || '';

  validationBadgeEl.hidden = false;
  validationBadgeEl.className =
    'code-view-validation' +
    (explained.ok
      ? ' code-view-validation--ok'
      : ' code-view-validation--err') +
    (explained.clickable ? ' code-view-validation--clickable' : '');

  // Label always fully visible ("Valid JSON" / "Invalid YAML"); only detail ellipsizes
  const labelEl = document.createElement('span');
  labelEl.className = 'code-view-validation-label';
  labelEl.textContent = explained.label;

  validationBadgeEl.replaceChildren(labelEl);
  if (explained.detail) {
    const detailEl = document.createElement('span');
    detailEl.className = 'code-view-validation-detail';
    detailEl.textContent = explained.detail;
    validationBadgeEl.appendChild(detailEl);
  }

  validationBadgeEl.title = explained.tooltip;
  validationBadgeEl.setAttribute(
    'aria-label',
    explained.explanation || explained.badgeText
  );
}

/**
 * Expose last validation for tests (reads current badge state).
 * @returns {{ visible: boolean, ok: boolean|null, text: string, explanation: string }}
 */
export function getValidationBadgeState() {
  if (!validationBadgeEl || validationBadgeEl.hidden) {
    return { visible: false, ok: null, text: '', explanation: '' };
  }
  const ok = validationBadgeEl.classList.contains('code-view-validation--ok');
  const err = validationBadgeEl.classList.contains('code-view-validation--err');
  return {
    visible: true,
    ok: ok ? true : err ? false : null,
    text: validationBadgeEl.textContent || '',
    explanation: lastValidationExplanation || ''
  };
}
