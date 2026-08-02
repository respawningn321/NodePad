/**
 * Code View — toggleable read-only assembly panel + browser-style Head tabs
 */

import { assemble } from '../model/assembler.js';

let panelEl = null;
let codeEl = null;
let titleCheckbox = null;
let tabStripEl = null;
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

  const title = document.createElement('span');
  title.textContent = 'Code View';
  header.appendChild(title);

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

/** Show or hide the Code View */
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

/** Update the Code View content + tabs from project */
export function updateCodeView(project) {
  if (!codeEl) return;
  if (titleCheckbox) titleCheckbox.checked = !!project.showTitlesInCodeView;
  if (!open && !project.codeViewOpen) return;
  if (project.codeViewOpen && !open) showCodeView(true);

  renderTabs(project);

  const code = assemble(project);
  codeEl.textContent =
    code ||
    '// No active path.\n// Right-click empty canvas → New Head / New File, then connect nodes below it.';
}
