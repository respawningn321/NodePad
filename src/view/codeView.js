/**
 * Side panel — Document View and Package View share one chrome.
 * (Module / CSS ids keep codeView* names for internal compatibility.)
 *
 * Ticket 4.4: live JSON/YAML validity badge in the header (informational only).
 * 0.2.2: Package View preview + Copy.
 * 0.2.6: Send / Paste / review tabs / Accept Reject Resend.
 */

import { assemble } from '../model/assembler.js';
import { getNode } from '../model/hierarchy.js';
import { readCodeLanguage, normalizeDocumentType } from '../model/documentStructure.js';
import {
  validateAssembledOutput,
  explainValidationResult
} from '../model/validateOutput.js';
import { packageViewBody, listPackageTabs } from '../model/packageReply.js';
import { isLiveTransportConfigured, readProjectTransport } from '../model/mailTransport.js';
import {
  buildDocumentSlots,
  isWritableSegment,
  slotHighlightOwners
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
  insertPlainNewline
} from './fieldEditing.js';
import { buildDocumentViewStructureBar } from './structureChrome.js';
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
let onPasteReply = null;
let onSendPackage = null;
let onAcceptReply = null;
let onRejectReply = null;
let onResendPackage = null;
let onSelectPackageTab = null;
let onClosePackageTab = null;
let onSlotChange = null;
let onSlotFocus = null;
/** @type {import('./structureChrome.js').StructureChromeActions} */
let structureActions = {};
/** Debounce Document View slot writes while typing. */
const SLOT_WRITE_DEBOUNCE_MS = 120;
let slotWriteTimer = null;
let slotWriteEl = null;
/** @type {HTMLElement|null} */
let lastReplyWrapEl = null;
/** @type {HTMLElement|null} */
let lastReplyBodyEl = null;
/** @type {HTMLElement|null} */
let reviewWrapEl = null;
/** @type {HTMLInputElement|null} */
let reviewBeforeTitleEl = null;
/** @type {HTMLTextAreaElement|null} */
let reviewBeforeContentEl = null;
/** @type {HTMLInputElement|null} */
let reviewAfterTitleEl = null;
/** @type {HTMLTextAreaElement|null} */
let reviewAfterContentEl = null;
/** @type {HTMLElement|null} */
let reviewNotesEl = null;
/** @type {HTMLElement|null} */
let steeringWrapEl = null;
/** @type {HTMLTextAreaElement|null} */
let steeringEl = null;
/** Live project/opts for a rebuild once the caret leaves a slot. */
let lastSlotsProject = null;
let lastSlotsOpts = {};
/** @type {HTMLElement|null} */
let structureBarEl = null;
/** Node whose Document View slots last received focus (survives dropdown clicks). */
let focusedNodeId = null;

const EMPTY_DOCUMENT_PLACEHOLDER =
  '// No active path.\n// Right-click empty canvas → New Head / New File, then connect nodes below it.';

/**
 * Package View header actions. Send/Resend only when a live transport is set.
 * Pending review swaps Send/Paste for Accept / Reject / Resend.
 * @param {{ liveConfigured?: boolean, pendingReview?: boolean }} [state]
 * @returns {{ id: string, label: string, short: string }[]}
 */
export function getPackageViewMailActions(state = {}) {
  if (state.pendingReview) {
    const actions = [
      { id: 'accept-reply', label: 'Accept', short: 'Accept' },
      { id: 'reject-reply', label: 'Reject', short: 'Reject' }
    ];
    if (state.liveConfigured) {
      actions.push({
        id: 'resend-package',
        label: 'Resend',
        short: 'Resend'
      });
    }
    return actions;
  }
  const actions = [
    { id: 'copy-package', label: 'Copy package', short: 'Copy' },
    { id: 'paste-reply', label: 'Paste reply', short: 'Paste' }
  ];
  if (state.liveConfigured) {
    actions.splice(1, 0, {
      id: 'send-package',
      label: 'Send to model',
      short: 'Send'
    });
  }
  return actions;
}

/** Create panel and return it for mounting into the shell */
export function initCodeView(options = {}) {
  onSelectTab = options.onSelectTab || null;
  onCloseTab = options.onCloseTab || null;
  onExportDocument = options.onExportDocument || null;
  onCopyDocument = options.onCopyDocument || null;
  onCopyPackage = options.onCopyPackage || null;
  onPasteReply = options.onPasteReply || null;
  onSendPackage = options.onSendPackage || null;
  onAcceptReply = options.onAcceptReply || null;
  onRejectReply = options.onRejectReply || null;
  onResendPackage = options.onResendPackage || null;
  onSelectPackageTab = options.onSelectPackageTab || null;
  onClosePackageTab = options.onClosePackageTab || null;
  onSlotChange = options.onSlotChange || null;
  onSlotFocus = options.onSlotFocus || null;
  structureActions = options.structureActions || {};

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
  copyPackageBtn.className = 'ui-btn code-view-export-btn code-view-outgoing-btn';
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

  const sendPackageBtn = document.createElement('button');
  sendPackageBtn.type = 'button';
  sendPackageBtn.className =
    'ui-btn code-view-export-btn code-view-send-btn code-view-outgoing-btn';
  sendPackageBtn.id = 'btn-send-package';
  sendPackageBtn.innerHTML =
    '<span class="code-view-btn-full">Send to model</span>' +
    '<span class="code-view-btn-short">Send</span>';
  sendPackageBtn.title = 'Send the computed Package via the live transport in Settings';
  sendPackageBtn.hidden = true;
  sendPackageBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (onSendPackage) onSendPackage({ steeringNote: readSteeringNote() });
  });
  packageActionsEl.appendChild(sendPackageBtn);

  const pasteReplyBtn = document.createElement('button');
  pasteReplyBtn.type = 'button';
  pasteReplyBtn.className = 'ui-btn code-view-export-btn code-view-outgoing-btn';
  pasteReplyBtn.id = 'btn-paste-reply';
  pasteReplyBtn.innerHTML =
    '<span class="code-view-btn-full">Paste reply</span>' +
    '<span class="code-view-btn-short">Paste</span>';
  pasteReplyBtn.title =
    'Paste a JSON reply for this node (version, nodeId, title, content, notes)';
  pasteReplyBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (onPasteReply) onPasteReply();
  });
  packageActionsEl.appendChild(pasteReplyBtn);

  const acceptBtn = document.createElement('button');
  acceptBtn.type = 'button';
  acceptBtn.className = 'ui-btn code-view-export-btn code-view-review-btn';
  acceptBtn.id = 'btn-accept-reply';
  acceptBtn.innerHTML =
    '<span class="code-view-btn-full">Accept</span>' +
    '<span class="code-view-btn-short">Accept</span>';
  acceptBtn.title = 'Write the proposed title and content onto this node';
  acceptBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (onAcceptReply) onAcceptReply(readReviewDraft());
  });
  packageActionsEl.appendChild(acceptBtn);

  const rejectBtn = document.createElement('button');
  rejectBtn.type = 'button';
  rejectBtn.className = 'ui-btn code-view-export-btn code-view-review-btn';
  rejectBtn.id = 'btn-reject-reply';
  rejectBtn.innerHTML =
    '<span class="code-view-btn-full">Reject</span>' +
    '<span class="code-view-btn-short">Reject</span>';
  rejectBtn.title = 'Dismiss this reply without changing the node';
  rejectBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (onRejectReply) onRejectReply();
  });
  packageActionsEl.appendChild(rejectBtn);

  const resendBtn = document.createElement('button');
  resendBtn.type = 'button';
  resendBtn.className =
    'ui-btn code-view-export-btn code-view-review-btn code-view-resend-btn';
  resendBtn.id = 'btn-resend-package';
  resendBtn.innerHTML =
    '<span class="code-view-btn-full">Resend</span>' +
    '<span class="code-view-btn-short">Resend</span>';
  resendBtn.title = 'Send again with the previous attempt and a steering note';
  resendBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (onResendPackage) onResendPackage({ steeringNote: readSteeringNote() });
  });
  packageActionsEl.appendChild(resendBtn);

  header.appendChild(packageActionsEl);

  panelEl.appendChild(header);

  // Browser-style tab strip for open Heads
  tabStripEl = document.createElement('div');
  tabStripEl.className = 'code-view-tabs';
  tabStripEl.setAttribute('role', 'tablist');
  panelEl.appendChild(tabStripEl);

  structureBarEl = document.createElement('div');
  structureBarEl.className = 'dv-structure-bar';
  structureBarEl.hidden = true;
  panelEl.appendChild(structureBarEl);

  codeEl = document.createElement('pre');
  codeEl.className = 'code-view-content';
  codeEl.addEventListener('focusin', onDocumentViewFocusIn);
  panelEl.appendChild(codeEl);
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
  }

  lastReplyWrapEl = document.createElement('section');
  lastReplyWrapEl.className = 'code-view-last-reply';
  lastReplyWrapEl.hidden = true;
  const lastReplyLabel = document.createElement('div');
  lastReplyLabel.className = 'code-view-last-reply-label';
  lastReplyLabel.textContent = 'Last reply';
  lastReplyBodyEl = document.createElement('pre');
  lastReplyBodyEl.className = 'code-view-last-reply-body';
  lastReplyWrapEl.appendChild(lastReplyLabel);
  lastReplyWrapEl.appendChild(lastReplyBodyEl);
  panelEl.appendChild(lastReplyWrapEl);

  reviewWrapEl = document.createElement('section');
  reviewWrapEl.className = 'package-review';
  reviewWrapEl.hidden = true;

  const beforeBlock = document.createElement('div');
  beforeBlock.className = 'package-review-col';
  const beforeLabel = document.createElement('div');
  beforeLabel.className = 'package-review-heading';
  beforeLabel.textContent = 'Before';
  beforeBlock.appendChild(beforeLabel);
  const beforeTitle = makeReviewField('Title', 'input');
  reviewBeforeTitleEl = beforeTitle.input;
  reviewBeforeTitleEl.readOnly = true;
  beforeBlock.appendChild(beforeTitle.wrap);
  const beforeContent = makeReviewField('Content', 'textarea');
  reviewBeforeContentEl = beforeContent.input;
  reviewBeforeContentEl.readOnly = true;
  beforeBlock.appendChild(beforeContent.wrap);
  reviewWrapEl.appendChild(beforeBlock);

  const afterBlock = document.createElement('div');
  afterBlock.className = 'package-review-col';
  const afterLabel = document.createElement('div');
  afterLabel.className = 'package-review-heading';
  afterLabel.textContent = 'After';
  afterBlock.appendChild(afterLabel);
  const afterTitle = makeReviewField('Title', 'input');
  reviewAfterTitleEl = afterTitle.input;
  afterBlock.appendChild(afterTitle.wrap);
  const afterContent = makeReviewField('Content', 'textarea');
  reviewAfterContentEl = afterContent.input;
  afterBlock.appendChild(afterContent.wrap);
  reviewWrapEl.appendChild(afterBlock);

  const notesBlock = document.createElement('div');
  notesBlock.className = 'package-review-notes';
  const notesLabel = document.createElement('div');
  notesLabel.className = 'package-review-heading';
  notesLabel.textContent = 'Notes';
  reviewNotesEl = document.createElement('pre');
  reviewNotesEl.className = 'package-review-notes-body';
  notesBlock.appendChild(notesLabel);
  notesBlock.appendChild(reviewNotesEl);
  reviewWrapEl.appendChild(notesBlock);
  panelEl.appendChild(reviewWrapEl);

  steeringWrapEl = document.createElement('label');
  steeringWrapEl.className = 'package-steering';
  steeringWrapEl.hidden = true;
  const steeringLabel = document.createElement('span');
  steeringLabel.className = 'package-steering-label';
  steeringLabel.textContent = 'Steering note';
  steeringEl = document.createElement('textarea');
  steeringEl.className = 'package-steering-input';
  steeringEl.rows = 2;
  steeringEl.placeholder = 'Optional note for Send / Resend';
  steeringWrapEl.appendChild(steeringLabel);
  steeringWrapEl.appendChild(steeringEl);
  panelEl.appendChild(steeringWrapEl);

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

function makeReviewField(label, tag) {
  const wrap = document.createElement('label');
  wrap.className = 'package-review-field';
  const name = document.createElement('span');
  name.className = 'package-review-label';
  name.textContent = label;
  const input = document.createElement(tag);
  input.className =
    tag === 'textarea' ? 'package-review-textarea' : 'package-review-input';
  wrap.appendChild(name);
  wrap.appendChild(input);
  return { wrap, input };
}

function readSteeringNote() {
  return steeringEl ? steeringEl.value : '';
}

function readReviewDraft() {
  return {
    title: reviewAfterTitleEl ? reviewAfterTitleEl.value : '',
    content: reviewAfterContentEl ? reviewAfterContentEl.value : ''
  };
}

function tabLabelForHead(node) {
  if (!node) return 'Head';
  const t = (node.title || '').trim();
  return t || 'untitled';
}

function renderTabs(project, opts = {}) {
  if (!tabStripEl) return;
  if (getSidePanel(project) === SIDE_PANEL_PACKAGE) {
    renderPackageTabs(project, opts);
    return;
  }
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

function renderPackageTabs(project, opts = {}) {
  if (!tabStripEl) return;
  tabStripEl.innerHTML = '';
  const selectedId = opts.selectedId || null;
  const tabs = Array.isArray(opts.packageTabs)
    ? opts.packageTabs
    : listPackageTabs(project, selectedId);
  if (!tabs.length) {
    const empty = document.createElement('div');
    empty.className = 'code-view-tabs-empty';
    empty.textContent = 'Select a document node to package';
    empty.title = empty.textContent;
    tabStripEl.appendChild(empty);
    return;
  }
  for (const item of tabs) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'code-view-tab';
    tab.setAttribute('role', 'tab');
    tab.dataset.nodeId = item.nodeId;
    if (item.pending) tab.classList.add('code-view-tab--pending');
    if (selectedId === item.nodeId) {
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
    } else {
      tab.setAttribute('aria-selected', 'false');
    }

    const label = document.createElement('span');
    label.className = 'code-view-tab-label';
    label.textContent = item.title || 'untitled';
    label.title = item.title || 'untitled';
    tab.appendChild(label);

    if (item.pending && item.nodeId !== selectedId) {
      const closeBtn = document.createElement('span');
      closeBtn.className = 'code-view-tab-close';
      closeBtn.textContent = '×';
      closeBtn.title = 'Hide tab (reply stays pending)';
      closeBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (onClosePackageTab) onClosePackageTab(item.nodeId);
      });
      tab.appendChild(closeBtn);
    }

    tab.addEventListener('click', e => {
      e.preventDefault();
      if (onSelectPackageTab) onSelectPackageTab(item.nodeId);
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
  if (!open || next !== SIDE_PANEL_DOCUMENT) {
    clearDocumentViewFocus();
  }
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
  if (
    !project ||
    getSidePanel(project) !== SIDE_PANEL_DOCUMENT ||
    !open
  ) {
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
  return Array.from(slots, s => getEditablePlainText(s)).join('\n');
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
    setChromeText(prefix, commentGutter(wrap.linePrefix, text));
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
 * Update the side panel from project.
 * @param {object} project
 * @param {{ reachable?: Set<string>, selectedId?: string|null }} [opts]
 */
export function updateCodeView(project, opts = {}) {
  if (!codeEl) return;

  lastSlotsProject = project;
  lastSlotsOpts = opts;
  const mode = getSidePanel(project);
  if (mode === SIDE_PANEL_HIDDEN && !open) return;
  showSidePanel(mode);
  if (mode === SIDE_PANEL_HIDDEN) return;

  if (mode === SIDE_PANEL_PACKAGE) {
    if (slotWriteEl) flushSlotWrite(slotWriteEl);
    else clearSlotWriteTimer();
    codeEl.classList.remove('code-view-slots');
    const body = packageViewBody(project, opts.selectedId);
    const live =
      opts.liveConfigured === true ||
      isLiveTransportConfigured(readProjectTransport(project));
    const pending = body.pendingReview === true;
    if (panelEl) {
      panelEl.classList.toggle('code-view-panel--live', live);
      panelEl.classList.toggle('code-view-panel--review', pending);
    }
    const actionIds = new Set(
      getPackageViewMailActions({
        liveConfigured: live,
        pendingReview: pending
      }).map(a => a.id)
    );
    const packageButtons = [
      ['btn-copy-package', 'copy-package'],
      ['btn-send-package', 'send-package'],
      ['btn-paste-reply', 'paste-reply'],
      ['btn-accept-reply', 'accept-reply'],
      ['btn-reject-reply', 'reject-reply'],
      ['btn-resend-package', 'resend-package']
    ];
    for (const [elId, actionId] of packageButtons) {
      const el = document.getElementById(elId);
      if (el) el.hidden = !actionIds.has(actionId);
    }
    renderTabs(project, opts);
    if (pending) {
      if (body.review) {
        codeEl.hidden = true;
        if (reviewWrapEl) reviewWrapEl.hidden = false;
        if (reviewBeforeTitleEl) {
          reviewBeforeTitleEl.value = body.review.currentTitle;
        }
        if (reviewBeforeContentEl) {
          reviewBeforeContentEl.value = body.review.currentContent;
        }
        if (reviewAfterTitleEl && document.activeElement !== reviewAfterTitleEl) {
          reviewAfterTitleEl.value = body.review.proposedTitle;
        }
        if (
          reviewAfterContentEl &&
          document.activeElement !== reviewAfterContentEl
        ) {
          reviewAfterContentEl.value = body.review.proposedContent;
        }
        if (reviewNotesEl) {
          reviewNotesEl.textContent = body.review.notes || '—';
        }
        if (lastReplyWrapEl) lastReplyWrapEl.hidden = true;
      } else {
        codeEl.hidden = true;
        if (reviewWrapEl) reviewWrapEl.hidden = true;
        if (lastReplyWrapEl && lastReplyBodyEl) {
          lastReplyWrapEl.hidden = false;
          lastReplyBodyEl.textContent = body.lastReply || '';
        }
      }
    } else {
      codeEl.hidden = false;
      codeEl.textContent = body.preview;
      if (reviewWrapEl) reviewWrapEl.hidden = true;
      if (lastReplyWrapEl && lastReplyBodyEl) {
        const raw = body.lastReply || '';
        lastReplyWrapEl.hidden = !raw;
        lastReplyBodyEl.textContent = raw;
      }
    }
    if (steeringWrapEl) steeringWrapEl.hidden = !live;
    clearDocumentViewFocus();
    return;
  }

  if (lastReplyWrapEl) lastReplyWrapEl.hidden = true;
  if (reviewWrapEl) reviewWrapEl.hidden = true;
  if (steeringWrapEl) steeringWrapEl.hidden = true;
  if (codeEl) codeEl.hidden = false;
  if (panelEl) {
    panelEl.classList.remove('code-view-panel--live');
    panelEl.classList.remove('code-view-panel--review');
  }

  renderTabs(project, opts);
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
