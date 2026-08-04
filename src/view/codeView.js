/**
 * Document View — toggleable read-only assembly panel + browser-style Head tabs
 * (Module / CSS ids keep codeView* names for internal compatibility.)
 *
 * Ticket 4.4: live JSON/YAML validity badge in the header (informational only).
 */

import { assemble, normalizeDocumentType } from '../model/assembler.js';
import { getNode } from '../model/hierarchy.js';
import { validateAssembledOutput } from '../model/validateOutput.js';

let panelEl = null;
let codeEl = null;
let titleCheckbox = null;
let tabStripEl = null;
/** @type {HTMLElement|null} */
let validationBadgeEl = null;
let open = false;
let onToggleTitles = null;
let onSelectTab = null;
let onCloseTab = null;

/** Create panel and return it for mounting into the shell */
export function initCodeView(options = {}) {
  onToggleTitles = options.onToggleTitles || null;
  onSelectTab = options.onSelectTab || null;
  onCloseTab = options.onCloseTab || null;

  panelEl = document.createElement('div');
  panelEl.className = 'code-view-panel';
  panelEl.style.display = 'none';

  const header = document.createElement('div');
  header.className = 'code-view-header';

  const titleRow = document.createElement('div');
  titleRow.className = 'code-view-header-left';
  titleRow.style.cssText =
    'display:flex;align-items:center;gap:10px;min-width:0;';

  const title = document.createElement('span');
  title.textContent = 'Document View';
  titleRow.appendChild(title);

  validationBadgeEl = document.createElement('span');
  validationBadgeEl.className = 'code-view-validation';
  validationBadgeEl.hidden = true;
  validationBadgeEl.setAttribute('role', 'status');
  validationBadgeEl.setAttribute('aria-live', 'polite');
  titleRow.appendChild(validationBadgeEl);

  header.appendChild(titleRow);

  const settings = document.createElement('div');
  settings.style.display = 'flex';
  settings.style.gap = '12px';
  settings.style.alignItems = 'center';

  const titleToggle = document.createElement('label');
  titleToggle.className = 'code-view-title-toggle';
  titleToggle.style.cssText = `
    font-size: 11px;
    color: var(--comment);
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 4px;
    font-weight: 400;
  `;
  titleCheckbox = document.createElement('input');
  titleCheckbox.type = 'checkbox';
  titleCheckbox.checked = true;
  titleCheckbox.addEventListener('change', () => {
    if (onToggleTitles) onToggleTitles();
    else if (window._onToggleTitles) window._onToggleTitles();
  });
  titleCheckbox.addEventListener('click', (e) => e.stopPropagation());
  const titleText = document.createElement('span');
  titleText.textContent = 'Show titles';
  titleToggle.appendChild(titleCheckbox);
  titleToggle.appendChild(titleText);
  settings.appendChild(titleToggle);
  header.appendChild(settings);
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
      panelEl.style.width = Math.max(280, Math.min(window.innerWidth * 0.7, startWidth + dx)) + 'px';
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  panelEl.appendChild(resizer);
  return panelEl;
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

/** Show or hide the Document View panel */
export function showCodeView(show) {
  if (!panelEl) return;
  open = !!show;
  panelEl.style.display = open ? 'flex' : 'none';

  const toggleBtn = document.getElementById('toggle-code-view');
  if (toggleBtn) toggleBtn.classList.toggle('active', open);
}

export function isCodeViewOpen() {
  return open;
}

/**
 * Update the Document View content + tabs from project.
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts] optional precomputed reachability (4.6)
 */
export function updateCodeView(project, opts = {}) {
  if (!codeEl) return;
  if (titleCheckbox) titleCheckbox.checked = !!project.showTitlesInCodeView;
  if (!open && !project.codeViewOpen) return;
  if (project.codeViewOpen && !open) showCodeView(true);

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

  if (result.kind === 'none' || !result.label) {
    validationBadgeEl.hidden = true;
    validationBadgeEl.textContent = '';
    validationBadgeEl.className = 'code-view-validation';
    validationBadgeEl.removeAttribute('title');
    return;
  }

  validationBadgeEl.hidden = false;
  validationBadgeEl.className =
    'code-view-validation' +
    (result.ok ? ' code-view-validation--ok' : ' code-view-validation--err');

  if (result.ok) {
    validationBadgeEl.textContent = result.label;
    validationBadgeEl.title = result.label;
  } else {
    // AC: “Invalid JSON: …” — show short detail in badge; full string in title
    const detail = result.detail ? `: ${result.detail}` : '';
    const full = result.label + detail;
    validationBadgeEl.textContent = full;
    validationBadgeEl.title = full;
  }
}

/**
 * Expose last validation for tests (reads current badge state).
 * @returns {{ visible: boolean, ok: boolean|null, text: string }}
 */
export function getValidationBadgeState() {
  if (!validationBadgeEl || validationBadgeEl.hidden) {
    return { visible: false, ok: null, text: '' };
  }
  const ok = validationBadgeEl.classList.contains('code-view-validation--ok');
  const err = validationBadgeEl.classList.contains('code-view-validation--err');
  return {
    visible: true,
    ok: ok ? true : err ? false : null,
    text: validationBadgeEl.textContent || ''
  };
}
