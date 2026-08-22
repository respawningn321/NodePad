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
  getSidePanel,
  SIDE_PANEL_HIDDEN,
  SIDE_PANEL_DOCUMENT,
  SIDE_PANEL_PACKAGE
} from '../model/project.js';
import { showToast } from './toast.js';

let panelEl = null;
let codeEl = null;
let headingEl = null;
let titleCheckbox = null;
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
let onToggleTitles = null;
let onSelectTab = null;
let onCloseTab = null;
let onExportDocument = null;
let onCopyDocument = null;
let onCopyPackage = null;

/** Create panel and return it for mounting into the shell */
export function initCodeView(options = {}) {
  onToggleTitles = options.onToggleTitles || null;
  onSelectTab = options.onSelectTab || null;
  onCloseTab = options.onCloseTab || null;
  onExportDocument = options.onExportDocument || null;
  onCopyDocument = options.onCopyDocument || null;
  onCopyPackage = options.onCopyPackage || null;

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

  const titleToggle = document.createElement('label');
  titleToggle.className = 'code-view-title-toggle';
  titleToggle.title = 'Include node titles in the assembled document';
  titleCheckbox = document.createElement('input');
  titleCheckbox.type = 'checkbox';
  titleCheckbox.checked = true;
  titleCheckbox.addEventListener('change', () => {
    if (onToggleTitles) onToggleTitles();
  });
  titleCheckbox.addEventListener('click', (e) => e.stopPropagation());
  const titleText = document.createElement('span');
  titleText.className = 'code-view-title-toggle-label';
  titleText.textContent = 'Show titles';
  titleToggle.appendChild(titleCheckbox);
  titleToggle.appendChild(titleText);
  settings.appendChild(titleToggle);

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
  // Read-only: no contentEditable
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
  // Wide enough for full "Copy document" / "Export document" + titles toggle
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

/**
 * Update the side panel from project.
 * @param {object} project
 * @param {{ reachable?: Set<string>, selectedId?: string|null }} [opts]
 */
export function updateCodeView(project, opts = {}) {
  if (!codeEl) return;
  if (titleCheckbox) titleCheckbox.checked = !!project.showTitlesInCodeView;

  const mode = getSidePanel(project);
  if (mode === SIDE_PANEL_HIDDEN && !open) return;
  showSidePanel(mode);
  if (mode === SIDE_PANEL_HIDDEN) return;

  if (mode === SIDE_PANEL_PACKAGE) {
    const preview = previewPackage(project, opts.selectedId);
    codeEl.textContent = preview.text;
    return;
  }

  renderTabs(project);

  const code = assemble(project, opts.reachable ? { reachable: opts.reachable } : {});
  codeEl.textContent =
    code ||
    '// No active path.\n// Right-click empty canvas → New Head / New File, then connect nodes below it.';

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
