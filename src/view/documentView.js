/**
 * Document View — slot editor, Structure bar, validation, leave-edit.
 *
 * Shared side-panel chrome (tabs, resizer, exclusive mode) lives in
 * `codeView.js`. This module does not own Package mail.
 */

import { assemble } from '../model/assembler.js';
import { getNode } from '../model/hierarchy.js';
import { readCodeLanguage, normalizeDocumentType } from '../model/documentStructure.js';
import {
  validateAssembledOutput,
  explainValidationResult
} from '../model/validateOutput.js';
import {
  buildDocumentSlots,
  isWritableSegment,
  joinSlotFieldTexts,
  slotHighlightOwners
} from '../model/documentSlots.js';
import { getSidePanel, SIDE_PANEL_DOCUMENT } from '../model/project.js';
import { showToast } from './toast.js';
import {
  classifyFieldKeydown,
  getEditablePlainText,
  insertPlainNewline
} from './fieldEditing.js';
import { buildDocumentViewStructureBar } from './structureChrome.js';
import { codeTitleCommentChrome } from '../model/translators/code.js';

/** @type {HTMLElement|null} */
let codeEl = null;
/** @type {HTMLElement|null} */
let validationBadgeEl = null;
/** Last human explanation for invalid JSON/YAML (click-to-toast). */
let lastValidationExplanation = '';
let onSlotChange = null;
let onSlotFocus = null;
/** @type {import('./structureChrome.js').StructureChromeActions} */
let structureActions = {};
/** Debounce Document View slot writes while typing. */
const SLOT_WRITE_DEBOUNCE_MS = 120;
let slotWriteTimer = null;
let slotWriteEl = null;
/** Live project/opts for a rebuild once the caret leaves a slot. */
let lastSlotsProject = null;
let lastSlotsOpts = {};
/** @type {HTMLElement|null} */
let structureBarEl = null;
/** Node whose Document View slots last received focus (survives dropdown clicks). */
let focusedNodeId = null;
/** True while Document View is the open side-panel mode. */
let active = false;

const EMPTY_DOCUMENT_PLACEHOLDER =
  '// No active path.\n// Right-click empty canvas → New Head / New File, then connect nodes below it.';

/**
 * Mount Document View actions + body into the shared panel.
 * @param {{
 *   panel: HTMLElement,
 *   headerLeft: HTMLElement,
 *   actionsHost: HTMLElement
 * }} hosts
 * @param {{
 *   onExportDocument?: Function,
 *   onCopyDocument?: Function,
 *   onSlotChange?: Function,
 *   onSlotFocus?: Function,
 *   structureActions?: import('./structureChrome.js').StructureChromeActions
 * }} [actions]
 */
export function mountDocumentView(hosts, actions = {}) {
  onSlotChange = actions.onSlotChange || null;
  onSlotFocus = actions.onSlotFocus || null;
  structureActions = actions.structureActions || {};

  validationBadgeEl = document.createElement('span');
  validationBadgeEl.className = 'code-view-validation';
  validationBadgeEl.hidden = true;
  validationBadgeEl.setAttribute('role', 'status');
  validationBadgeEl.setAttribute('aria-live', 'polite');
  validationBadgeEl.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (lastValidationExplanation) {
      showToast(lastValidationExplanation, 4200);
    }
  });
  hosts.headerLeft.appendChild(validationBadgeEl);

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'ui-btn code-view-export-btn';
  copyBtn.id = 'btn-copy-document';
  copyBtn.innerHTML =
    '<span class="code-view-btn-full">Copy document</span>' +
    '<span class="code-view-btn-short">Copy</span>';
  copyBtn.title =
    'Copy the full assembled Document View text as plain text (selection copy still works in the panel)';
  copyBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onCopyDocument) actions.onCopyDocument();
  });
  hosts.actionsHost.appendChild(copyBtn);

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'ui-btn code-view-export-btn';
  exportBtn.id = 'btn-export-document';
  exportBtn.innerHTML =
    '<span class="code-view-btn-full">Export document</span>' +
    '<span class="code-view-btn-short">Export</span>';
  exportBtn.title =
    'Download the assembled Document View for the Active Head (not the project graph)';
  exportBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (actions.onExportDocument) actions.onExportDocument();
  });
  hosts.actionsHost.appendChild(exportBtn);

  const body = document.createElement('div');
  body.className = 'code-view-document-body';

  structureBarEl = document.createElement('div');
  structureBarEl.className = 'dv-structure-bar';
  structureBarEl.hidden = true;
  body.appendChild(structureBarEl);

  codeEl = document.createElement('pre');
  codeEl.className = 'code-view-content';
  codeEl.addEventListener('focusin', onDocumentViewFocusIn);
  body.appendChild(codeEl);

  hosts.panel.appendChild(body);

  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
  }
}

/** Leave Document View focus rules (Package View is open, or panel hidden). */
export function deactivateDocumentView() {
  active = false;
  if (slotWriteEl) flushSlotWrite(slotWriteEl);
  else clearSlotWriteTimer();
  clearDocumentViewFocus();
  if (validationBadgeEl) {
    lastValidationExplanation = '';
    validationBadgeEl.hidden = true;
  }
}

/**
 * Paint slots, Structure bar, and validation for the Active Head.
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts]
 */
export function updateDocumentView(project, opts = {}) {
  if (!codeEl) return;
  active = true;
  lastSlotsProject = project;
  lastSlotsOpts = opts;

  if (codeEl) codeEl.hidden = false;

  const assembleOpts = opts.reachable ? { reachable: opts.reachable } : {};
  if (isDocumentSlotFocused()) {
    // Keep the caret; still retarget Code comment wrappers (language change).
    patchLiveCodeCommentChrome(project);
    applyDvFocusClasses();
    refreshStructureBar();
    if (typeof onSlotFocus === 'function') onSlotFocus(focusedNodeId);
    updateValidationBadge(project, assemble(project, assembleOpts));
    return;
  }

  const code = renderDocumentSlots(project, opts);
  refreshStructureBar();
  if (typeof onSlotFocus === 'function') onSlotFocus(focusedNodeId);
  updateValidationBadge(project, code);
}

function isDocumentSlotFocused() {
  if (!codeEl || typeof document === 'undefined') return false;
  const el = document.activeElement;
  return !!(el && codeEl.contains(el) && el.classList?.contains('dv-slot'));
}

/**
 * True when the pointer is inside Document View (slots, Structure bar, chrome).
 * Canvas, top bar, and sidebar are leave-edit.
 * @param {EventTarget|null|undefined} target
 * @returns {boolean}
 */
export function isDocumentViewEditTarget(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return !!target.closest('.code-view-panel');
}

/**
 * Leave the slot editor without hiding the panel. Flushes a pending write,
 * blurs the caret, and clears the focus ring / canvas dv-focus.
 * Canvas node mousedown preventDefault, so this must run on pointerdown
 * capture rather than waiting for a native blur.
 */
export function leaveDocumentViewEdit() {
  const slotFocused = isDocumentSlotFocused();
  if (!slotFocused && !slotWriteEl && !focusedNodeId) return;
  if (slotWriteEl) flushSlotWrite(slotWriteEl);
  if (slotFocused && typeof document !== 'undefined') {
    const el = document.activeElement;
    if (el && typeof el.blur === 'function') el.blur();
  }
  clearDocumentViewFocus();
}

function onDocumentPointerDown(e) {
  if (!active) return;
  if (isDocumentViewEditTarget(e.target)) return;
  leaveDocumentViewEdit();
}

/** @returns {string|null} */
export function getDocumentViewFocusId() {
  return focusedNodeId;
}

function onDocumentViewFocusIn(e) {
  const slot = e.target?.closest?.('.dv-slot');
  if (!slot || !codeEl?.contains(slot)) return;
  setFocusedNode(slot.dataset.nodeId || null);
}

function setFocusedNode(nodeId) {
  const next = nodeId || null;
  if (focusedNodeId === next) {
    applyDvFocusClasses();
    return;
  }
  focusedNodeId = next;
  applyDvFocusClasses();
  refreshStructureBar();
  if (typeof onSlotFocus === 'function') onSlotFocus(focusedNodeId);
}

function applyDvFocusClasses() {
  if (!codeEl) return;
  const nodes = codeEl.querySelectorAll('.dv-node');
  for (const el of nodes) {
    const id = el.dataset.nodeId;
    el.classList.toggle('dv-focused', !!focusedNodeId && id === focusedNodeId);
  }
}

function clearDocumentViewFocus() {
  if (!focusedNodeId) {
    applyDvFocusClasses();
    refreshStructureBar();
    return;
  }
  focusedNodeId = null;
  applyDvFocusClasses();
  refreshStructureBar();
  if (typeof onSlotFocus === 'function') onSlotFocus(null);
}

function wrapNodeArea(children, nodeId) {
  const wrap = document.createElement('span');
  wrap.className = 'dv-node';
  wrap.dataset.nodeId = nodeId;
  for (const el of children) {
    if (el) wrap.appendChild(el);
  }
  return wrap;
}

function consumeRenderedSegment(slots, i, owners, owner) {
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
    let sameRun = true;
    if (owner) {
      for (let k = 1; k < used; k++) {
        if (owners[i + k] !== owner) {
          sameRun = false;
          break;
        }
      }
    }
    if (sameRun) {
      return { el: renderCommentGroup(seg, title, suffix), used };
    }
  }
  return { el: renderSlotSegment(seg), used: 1 };
}

function refreshStructureBar() {
  if (!structureBarEl) return;
  const project = lastSlotsProject;
  if (!project || getSidePanel(project) !== SIDE_PANEL_DOCUMENT || !active) {
    structureBarEl.hidden = true;
    structureBarEl.replaceChildren();
    return;
  }
  let node = focusedNodeId ? getNode(project, focusedNodeId) : null;
  if (focusedNodeId && !node) {
    focusedNodeId = null;
    applyDvFocusClasses();
    if (typeof onSlotFocus === 'function') onSlotFocus(null);
  }
  node = focusedNodeId ? getNode(project, focusedNodeId) : null;
  const next = buildDocumentViewStructureBar(project, node, structureActions);
  structureBarEl.replaceWith(next);
  structureBarEl = next;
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
  onSlotChange(nodeId, field, collectSlotFieldText(el, nodeId, field));
}

/**
 * Dual-path list/array lines may be several writable segments of one field.
 * Reconstruct the node field by joining those slots in document order.
 * @param {HTMLElement} el
 * @param {string} nodeId
 * @param {string} field
 */
function collectSlotFieldText(el, nodeId, field) {
  if (!codeEl) return getEditablePlainText(el);
  const slots = codeEl.querySelectorAll(
    `.dv-slot[data-node-id="${nodeId}"][data-field="${field}"]`
  );
  if (!slots || slots.length <= 1) return getEditablePlainText(el);
  return joinSlotFieldTexts(Array.from(slots, s => getEditablePlainText(s)));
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

function setChromeText(el, text) {
  if (!el || el.textContent === text) return;
  el.textContent = text;
}

/**
 * Head language can change while a title slot is focused. Full replace
 * would drop the caret; retarget existing comment chrome instead.
 * @param {object} project
 */
function patchLiveCodeCommentChrome(project) {
  if (!codeEl) return;
  const head = project?.activeHeadId
    ? getNode(project, project.activeHeadId)
    : null;
  if (normalizeDocumentType(head?.documentType) !== 'code') return;
  const lang = readCodeLanguage(head);
  const slots = codeEl.querySelectorAll('.dv-slot-title[data-comment-lang]');
  for (const el of slots) {
    el.dataset.commentLang = lang;
    syncCommentChrome(el);
  }
}

/** After leaving slots, rebuild so empty titles omit chrome. */
function scheduleSlotsRebuildAfterBlur() {
  const run = () => {
    if (isDocumentSlotFocused() || !codeEl || !lastSlotsProject) return;
    if (getSidePanel(lastSlotsProject) !== SIDE_PANEL_DOCUMENT) return;
    const code = renderDocumentSlots(lastSlotsProject, lastSlotsOpts);
    updateValidationBadge(lastSlotsProject, code);
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(run);
    return;
  }
  run();
}

function syncCommentChrome(el) {
  const lang = el.dataset.commentLang;
  if (!lang) return;
  const text = getEditablePlainText(el);
  const wrap = codeTitleCommentChrome(lang, text);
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
    setChromeText(prefix, wrap.gutter);
    const suffix = block.querySelector('[data-comment-role="suffix"]');
    if (suffix) suffix.remove();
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
    setChromeText(prefix, wrap.prefix);
  }
  let suffix = block.querySelector('[data-comment-role="suffix"]');
  if (wrap.suffix) {
    if (!suffix) {
      suffix = makeChromeSpan(wrap.suffix, 'suffix');
      el.after(suffix);
    } else {
      setChromeText(suffix, wrap.suffix);
    }
  } else if (suffix) {
    suffix.remove();
  }
}

function renderSlotSegment(seg) {
  if (seg.kind === 'chrome') {
    const span = makeChromeSpan(
      seg.text,
      seg.role === 'comment-prefix'
        ? 'prefix'
        : seg.role === 'comment-suffix'
          ? 'suffix'
          : ''
    );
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
  span.addEventListener('blur', () => {
    flushSlotWrite(span);
    scheduleSlotsRebuildAfterBlur();
  });
  span.addEventListener('keydown', onSlotKeydown);
  span.addEventListener('paste', onSlotPaste);
  span.addEventListener('mousedown', ev => ev.stopPropagation());
  return span;
}

function renderCommentGroup(prefixSeg, titleSeg, suffixSeg) {
  const wrap = codeTitleCommentChrome(titleSeg.commentLang, titleSeg.text);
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
  const owners = slotHighlightOwners(slots);
  const frag = document.createDocumentFragment();
  let i = 0;
  while (i < slots.length) {
    const owner = owners[i];
    if (!owner) {
      const next = consumeRenderedSegment(slots, i, owners, null);
      if (next.el) frag.appendChild(next.el);
      i += next.used;
      continue;
    }
    const kids = [];
    while (i < slots.length && owners[i] === owner) {
      const next = consumeRenderedSegment(slots, i, owners, owner);
      if (next.el) kids.push(next.el);
      i += next.used;
    }
    frag.appendChild(wrapNodeArea(kids, owner));
  }
  codeEl.replaceChildren(frag);
  applyDvFocusClasses();
  return assemble(project, assembleOpts);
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

  lastValidationExplanation = explained.ok ? '' : explained.explanation || '';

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
