/**
 * Side panel chrome — exclusive Document View / Package View.
 * Owns tabs, resizer, and which mode is open. Slot editor and mail room
 * live in `documentView.js` and `packageView.js`.
 * (Module / CSS ids keep codeView* names for internal compatibility.)
 */

import { getNode } from '../model/hierarchy.js';
import { listPackageTabs } from '../model/packageReply.js';
import {
  getSidePanel,
  SIDE_PANEL_HIDDEN,
  SIDE_PANEL_DOCUMENT,
  SIDE_PANEL_PACKAGE
} from '../model/project.js';
import {
  mountDocumentView,
  updateDocumentView,
  deactivateDocumentView
} from './documentView.js';
import {
  mountPackageView,
  updatePackageView,
  deactivatePackageView
} from './packageView.js';

let panelEl = null;
let headingEl = null;
let tabStripEl = null;
let open = false;
/** @type {'document'|'package'} */
let panelMode = SIDE_PANEL_DOCUMENT;
let onSelectTab = null;
let onCloseTab = null;
let onSelectPackageTab = null;
let onClosePackageTab = null;

/** Create panel and return it for mounting into the shell */
export function initCodeView(options = {}) {
  const documentActions = options.document || {};
  const packageActions = options.package || {};
  onSelectTab = options.onSelectTab || null;
  onCloseTab = options.onCloseTab || null;
  onSelectPackageTab = options.onSelectPackageTab || null;
  onClosePackageTab = options.onClosePackageTab || null;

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
  header.appendChild(titleRow);

  const documentActionsEl = document.createElement('div');
  documentActionsEl.className = 'code-view-header-actions code-view-document-actions';
  header.appendChild(documentActionsEl);

  const packageActionsEl = document.createElement('div');
  packageActionsEl.className = 'code-view-header-actions code-view-package-actions';
  header.appendChild(packageActionsEl);

  panelEl.appendChild(header);

  tabStripEl = document.createElement('div');
  tabStripEl.className = 'code-view-tabs';
  tabStripEl.setAttribute('role', 'tablist');
  panelEl.appendChild(tabStripEl);

  mountDocumentView(
    { panel: panelEl, headerLeft: titleRow, actionsHost: documentActionsEl },
    documentActions
  );
  mountPackageView({ panel: panelEl, actionsHost: packageActionsEl }, packageActions);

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

  resizer.addEventListener('mousedown', e => {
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
  const wide = panelEl.offsetWidth >= 420;
  panelEl.classList.toggle('code-view-panel--wide', wide);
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
    closeBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (onCloseTab) onCloseTab(id);
    });
    tab.appendChild(closeBtn);

    tab.addEventListener('click', e => {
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
    deactivateDocumentView();
  }
  if (!open || next !== SIDE_PANEL_PACKAGE) {
    deactivatePackageView();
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

/**
 * Update the side panel from project.
 * @param {object} project
 * @param {{ reachable?: Set<string>, selectedId?: string|null }} [opts]
 */
export function updateCodeView(project, opts = {}) {
  if (!panelEl) return;

  const mode = getSidePanel(project);
  if (mode === SIDE_PANEL_HIDDEN && !open) return;
  showSidePanel(mode);
  if (mode === SIDE_PANEL_HIDDEN) return;

  renderTabs(project, opts);
  if (mode === SIDE_PANEL_PACKAGE) {
    updatePackageView(project, opts);
    return;
  }
  updateDocumentView(project, opts);
}
