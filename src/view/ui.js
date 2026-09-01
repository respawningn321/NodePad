/**
 * UI — sidebar, top tabs, chrome, context menus, HEAD settings
 */

import { residualHeadControls } from '../model/documentStructure.js';
import {
  SIDE_PANEL_DOCUMENT,
  SIDE_PANEL_PACKAGE
} from '../model/project.js';
import { getFrameAction } from './viewportFrame.js';

/**
 * Which top-bar side-panel button is pressed for a mode.
 * Hidden clears both. The side panel does not paint these.
 * @param {unknown} mode
 * @returns {{ document: boolean, package: boolean }}
 */
export function sidePanelButtonActive(mode) {
  return {
    document: mode === SIDE_PANEL_DOCUMENT,
    package: mode === SIDE_PANEL_PACKAGE
  };
}

/** Four-corner fit mark for the sidebar Frame tool (pairs with a later mini-map). */
function makeFrameFitIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute(
    'd',
    'M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5'
  );
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linecap', 'square');
  svg.appendChild(path);
  return svg;
}

/** Shortcut modifier label for tooltips (⌘ on Apple, Ctrl elsewhere). */
function historyModKey() {
  if (typeof navigator === 'undefined') return 'Ctrl';
  const plat = navigator.platform || '';
  const ua = navigator.userAgent || '';
  if (/Mac|iPhone|iPad|iPod/i.test(plat) || /Mac OS X/i.test(ua)) return '⌘';
  return 'Ctrl';
}

/**
 * Initialize the UI chrome. Returns helpers for name updates etc.
 * When `handlers.shell` is provided, context-menu adapters and payload bind
 * to that session (no ambient window._*).
 *
 * @param {object} handlers
 * @param {ReturnType<typeof import('../appShell.js').createAppShell>} [handlers.shell]
 */
export function initUI(handlers) {
  const {
    shell = null,
    onToggleCodeView,
    onTogglePackageView,
    onShowShortcuts,
    onShowSettings,
    onNewProject,
    onLoadProject,
    onSaveProject,
    onUndo,
    onRedo,
    onNewNodeAtCenter,
    onSetActiveHead,
    onDuplicate,
    onDelete,
    onCreateNodeAt,
    onCreatePlanAt,
    onCreateHeadAt,
    onNewPlanAtCenter,
    onTogglePlans,
    onFrameView,
    onCodeSpacing,
    onIndentSize,
    onPlainIndentHelp,
    onJsonLayout,
    onConnectSelection,
    onConnectSelectionOrder,
    onConnectSpatial,
    onAttachSelection,
    onLinkSelection,
    onCopyPackage,
    onDownloadPackage,
    onDisconnectSelection,
    onSetAsContainer,
    onToggleApplyIndentation,
    onGroupSelection,
    onSelectionToFile,
    onRemoveFromContainer,
    onResetNodeSize,
    onToggleJsonIsArray,
    onToggleYamlIsSequence
  } = handlers;

  /** Context node id when a node menu is open (local if no shell). */
  let contextNodeId = null;

  // ── Top bar ──
  // Title + history stay left; Show plans + Document View stay right.
  // New / Open / Save / Keys live in Settings (sidebar cog).
  const topBar = document.createElement('div');
  topBar.className = 'top-bar';
  topBar.setAttribute('role', 'banner');

  const topStart = document.createElement('div');
  topStart.className = 'top-bar-start';

  const topEnd = document.createElement('div');
  topEnd.className = 'top-bar-end';

  const tab = document.createElement('div');
  tab.className = 'file-tab';
  tab.id = 'file-tab-name';
  tab.textContent = 'untitled';
  tab.title = 'Double-click to rename';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'file-name-input';
  nameInput.value = 'untitled';

  tab.addEventListener('dblclick', () => {
    nameInput.value = tab.textContent || 'untitled';
    tab.style.display = 'none';
    nameInput.style.display = 'block';
    nameInput.focus();
    nameInput.select();
  });

  function commitName() {
    tab.style.display = '';
    nameInput.style.display = 'none';
    const name = nameInput.value.trim() || 'untitled';
    tab.textContent = name;
    if (handlers.onSaveName) handlers.onSaveName(name);
  }

  nameInput.addEventListener('blur', commitName);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') nameInput.blur();
    if (e.key === 'Escape') {
      nameInput.value = tab.textContent;
      nameInput.blur();
    }
  });

  topStart.appendChild(tab);
  topStart.appendChild(nameInput);

  const mkBtn = (label, action, id) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-btn';
    if (id) button.id = id;
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  };

  const mod = historyModKey();
  const undoBtn = mkBtn('Undo', () => onUndo && onUndo(), 'btn-undo');
  const redoBtn = mkBtn('Redo', () => onRedo && onRedo(), 'btn-redo');
  undoBtn.title = `Undo (${mod}+Z)`;
  redoBtn.title =
    mod === '⌘' ? `Redo (${mod}+Shift+Z)` : `Redo (${mod}+Y or ${mod}+Shift+Z)`;
  undoBtn.disabled = true;
  redoBtn.disabled = true;
  topStart.appendChild(undoBtn);
  topStart.appendChild(redoBtn);

  const saveStatus = document.createElement('span');
  saveStatus.id = 'save-status';
  saveStatus.className = 'save-status';
  saveStatus.title =
    'Disk save status (project file). Browser autosave is separate and does not replace Save.';
  topStart.appendChild(saveStatus);

  const STATUS_TONES = {
    muted: 'var(--comment)',
    ok: 'var(--green)',
    warn: 'var(--yellow)',
    error: 'var(--red)'
  };

  const plansBtn = mkBtn('Show plans', () => onTogglePlans && onTogglePlans(), 'toggle-plans');
  plansBtn.title = 'Show or hide Plans (persisted with the project)';
  topEnd.appendChild(plansBtn);

  const toggleBtn = mkBtn('Document View', onToggleCodeView, 'toggle-code-view');
  toggleBtn.title =
    mod === '⌘'
      ? 'Toggle Document View (⌘+E)'
      : 'Toggle Document View (Ctrl+E)';
  topEnd.appendChild(toggleBtn);

  const packageBtn = mkBtn(
    'Package View',
    () => onTogglePackageView && onTogglePackageView(),
    'toggle-package-view'
  );
  packageBtn.title =
    mod === '⌘'
      ? 'Toggle Package View (⌘+Shift+E)'
      : 'Toggle Package View (Ctrl+Shift+E)';
  topEnd.appendChild(packageBtn);

  topBar.appendChild(topStart);
  topBar.appendChild(topEnd);
  document.body.appendChild(topBar);

  // Keep main/sidebar offset in sync when the bar wraps to multiple rows
  function syncTopBarHeight() {
    const h = Math.max(40, Math.ceil(topBar.getBoundingClientRect().height));
    document.documentElement.style.setProperty('--top-bar-height', `${h}px`);
  }
  syncTopBarHeight();
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncTopBarHeight());
    ro.observe(topBar);
  }
  window.addEventListener('resize', syncTopBarHeight);

  // ── Left sidebar ──
  const sidebar = document.createElement('aside');
  sidebar.className = 'sidebar';

  const frameAction = getFrameAction();
  const tools = [
    {
      icon: '⚙',
      title: 'Settings — New, Open, Save, and shortcuts',
      action: onShowSettings,
      id: 'btn-settings'
    },
    { icon: '+', title: 'New Node (center of view)', action: onNewNodeAtCenter },
    {
      icon: 'P',
      title: 'New Plan (center of view)',
      action: onNewPlanAtCenter
    },
    {
      icon: '◈',
      title: 'New Head / New File — right-click empty canvas',
      action: null
    },
    {
      icon: '⇔',
      title: 'Connect — drag handles, or select nodes → right-click Connect',
      action: null
    },
    { icon: '{}', title: 'Toggle Document View', action: onToggleCodeView },
    {
      iconEl: makeFrameFitIcon,
      title: `${frameAction.label} — ${frameAction.hint}`,
      action: onFrameView,
      id: frameAction.id,
      label: frameAction.label
    }
  ];

  for (const tool of tools) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sidebar-btn';
    if (tool.id) btn.id = tool.id;
    if (tool.iconEl) {
      btn.appendChild(tool.iconEl());
      if (tool.label) btn.setAttribute('aria-label', tool.label);
    } else {
      btn.textContent = tool.icon;
    }
    btn.title = tool.title;
    if (tool.action) btn.addEventListener('click', () => tool.action && tool.action());
    else btn.disabled = true;
    sidebar.appendChild(btn);
  }

  document.body.appendChild(sidebar);

  // ── Node context menu ──
  const ctxMenu = document.createElement('div');
  ctxMenu.className = 'context-menu';
  ctxMenu.id = 'node-context-menu';

  function getContextNodeId() {
    return shell ? shell.contextNodeId : contextNodeId;
  }

  const nodeItems = [
    {
      label: 'Set as active',
      action: () => onSetActiveHead && onSetActiveHead(getContextNodeId()),
      id: 'ctx-set-active'
    },
    {
      label: 'Set as container',
      action: () =>
        onSetAsContainer && onSetAsContainer(getContextNodeId(), true),
      id: 'ctx-set-container'
    },
    {
      label: 'Unset container',
      action: () =>
        onSetAsContainer && onSetAsContainer(getContextNodeId(), false),
      id: 'ctx-unset-container'
    },
    {
      label: 'Remove from container',
      action: () => onRemoveFromContainer && onRemoveFromContainer(),
      id: 'ctx-remove-from-container'
    },
    {
      label: 'Apply indentation',
      action: () =>
        onToggleApplyIndentation &&
        onToggleApplyIndentation(getContextNodeId()),
      id: 'ctx-apply-indent'
    },
    {
      label: 'Swap {} ↔ []',
      action: () =>
        onToggleJsonIsArray && onToggleJsonIsArray(getContextNodeId()),
      id: 'ctx-json-array'
    },
    {
      label: 'Swap mapping ↔ sequence',
      action: () =>
        onToggleYamlIsSequence &&
        onToggleYamlIsSequence(getContextNodeId()),
      id: 'ctx-yaml-sequence'
    },
    {
      label: 'Reset size',
      action: () =>
        onResetNodeSize && onResetNodeSize(getContextNodeId()),
      id: 'ctx-reset-size'
    },
    {
      label: 'Group',
      action: () => onGroupSelection && onGroupSelection(),
      id: 'ctx-group'
    },
    {
      label: 'To File',
      action: () => onSelectionToFile && onSelectionToFile(),
      id: 'ctx-to-file'
    },
    {
      label: 'Connect',
      action: () => onConnectSelection && onConnectSelection(),
      id: 'ctx-connect'
    },
    {
      label: 'Connect in selection order',
      action: () => onConnectSelectionOrder && onConnectSelectionOrder(),
      id: 'ctx-connect-order'
    },
    {
      label: 'Connect by position',
      action: () => onConnectSpatial && onConnectSpatial(),
      id: 'ctx-connect-spatial'
    },
    {
      label: 'Attach Plan',
      action: () => onAttachSelection && onAttachSelection(),
      id: 'ctx-attach'
    },
    {
      label: 'Link Plans',
      action: () => onLinkSelection && onLinkSelection(),
      id: 'ctx-link'
    },
    {
      label: 'Copy package',
      action: () => onCopyPackage && onCopyPackage(),
      id: 'ctx-copy-package'
    },
    {
      label: 'Download package',
      action: () => onDownloadPackage && onDownloadPackage(),
      id: 'ctx-download-package'
    },
    {
      label: 'Disconnect external edges',
      action: () => onDisconnectSelection && onDisconnectSelection(),
      id: 'ctx-disconnect'
    },
    {
      label: 'Duplicate',
      action: () => onDuplicate && onDuplicate(getContextNodeId()),
      id: 'ctx-duplicate'
    },
    {
      label: 'Delete',
      action: () => onDelete && onDelete(getContextNodeId()),
      id: 'ctx-delete',
      danger: true
    }
  ];

  for (const item of nodeItems) {
    const li = document.createElement('div');
    li.className = 'context-menu-item' + (item.danger ? ' danger' : '');
    if (item.id) li.id = item.id;
    li.textContent = item.label;
    li.addEventListener('click', (e) => {
      e.stopPropagation();
      hideMenus();
      if (item.action) item.action();
    });
    ctxMenu.appendChild(li);
  }

  // HEAD-only spacing section (shown when isHead)
  const spacingSep = document.createElement('div');
  spacingSep.className = 'context-menu-sep';
  spacingSep.id = 'ctx-spacing-sep';
  spacingSep.style.display = 'none';
  ctxMenu.appendChild(spacingSep);

  const spacingLabel = document.createElement('div');
  spacingLabel.className = 'context-menu-label';
  spacingLabel.id = 'ctx-spacing-label';
  spacingLabel.textContent = 'Document spacing';
  spacingLabel.style.display = 'none';
  ctxMenu.appendChild(spacingLabel);

  /** Head id whose structure settings are being edited (spacing / indent) */
  let settingsHeadId = null;

  const singleItem = document.createElement('div');
  singleItem.className = 'context-menu-item';
  singleItem.id = 'ctx-spacing-single';
  singleItem.textContent = 'Single spaced';
  singleItem.style.display = 'none';
  singleItem.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onCodeSpacing) onCodeSpacing('single', settingsHeadId);
  });
  ctxMenu.appendChild(singleItem);

  const doubleItem = document.createElement('div');
  doubleItem.className = 'context-menu-item';
  doubleItem.id = 'ctx-spacing-double';
  doubleItem.textContent = 'Double spaced';
  doubleItem.style.display = 'none';
  doubleItem.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onCodeSpacing) onCodeSpacing('double', settingsHeadId);
  });
  ctxMenu.appendChild(doubleItem);

  document.body.appendChild(ctxMenu);

  // ── HEAD settings popover (gear) — residual controls only, type-filtered (3.5) ──
  // High-frequency structure (object/array, mapping/sequence, MD types) is on-node.
  const headMenu = document.createElement('div');
  headMenu.className = 'context-menu node-settings-menu';
  headMenu.id = 'head-settings-menu';

  const headMenuHeading = document.createElement('div');
  headMenuHeading.className = 'context-menu-label';
  headMenuHeading.id = 'head-menu-heading';
  headMenuHeading.textContent = 'Head settings';
  headMenu.appendChild(headMenuHeading);

  // Spacing (plain)
  const headSpacingTitle = document.createElement('div');
  headSpacingTitle.className = 'context-menu-label';
  headSpacingTitle.id = 'head-spacing-title';
  headSpacingTitle.textContent = 'Document View spacing';
  headMenu.appendChild(headSpacingTitle);

  const headSingle = document.createElement('div');
  headSingle.className = 'context-menu-item';
  headSingle.id = 'head-spacing-single';
  headSingle.textContent = 'Single spaced';
  headSingle.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onCodeSpacing) onCodeSpacing('single', settingsHeadId);
  });
  headMenu.appendChild(headSingle);

  const headDouble = document.createElement('div');
  headDouble.className = 'context-menu-item';
  headDouble.id = 'head-spacing-double';
  headDouble.textContent = 'Double spaced';
  headDouble.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onCodeSpacing) onCodeSpacing('double', settingsHeadId);
  });
  headMenu.appendChild(headDouble);

  // First-line indent help (plain)
  const headIndentHelpItem = document.createElement('div');
  headIndentHelpItem.className = 'context-menu-item';
  headIndentHelpItem.id = 'head-plain-indent-help';
  headIndentHelpItem.textContent = 'First-line indent';
  headIndentHelpItem.title =
    'When on, apply Word-style first-line indent only (never reformats content)';
  headIndentHelpItem.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onPlainIndentHelp) {
      const currentlyOn = headIndentHelpItem.dataset.enabled === '1';
      onPlainIndentHelp(!currentlyOn, settingsHeadId);
    }
  });
  headMenu.appendChild(headIndentHelpItem);

  // JSON layout (pretty / compact)
  const headLayoutTitle = document.createElement('div');
  headLayoutTitle.className = 'context-menu-label';
  headLayoutTitle.id = 'head-layout-title';
  headLayoutTitle.textContent = 'JSON layout';
  headMenu.appendChild(headLayoutTitle);

  const headLayoutPretty = document.createElement('div');
  headLayoutPretty.className = 'context-menu-item';
  headLayoutPretty.id = 'head-layout-pretty';
  headLayoutPretty.textContent = 'Pretty';
  headLayoutPretty.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onJsonLayout) onJsonLayout('pretty', settingsHeadId);
  });
  headMenu.appendChild(headLayoutPretty);

  const headLayoutCompact = document.createElement('div');
  headLayoutCompact.className = 'context-menu-item';
  headLayoutCompact.id = 'head-layout-compact';
  headLayoutCompact.textContent = 'Compact';
  headLayoutCompact.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onJsonLayout) onJsonLayout('compact', settingsHeadId);
  });
  headMenu.appendChild(headLayoutCompact);

  // Indent size (plain / json / yaml)
  const indentTitle = document.createElement('div');
  indentTitle.className = 'context-menu-label';
  indentTitle.id = 'head-indent-title';
  indentTitle.textContent = 'Indent size';
  indentTitle.style.marginTop = '6px';
  headMenu.appendChild(indentTitle);

  const indentOptions = [
    { size: 2, label: '2 spaces' },
    { size: 4, label: '4 spaces' }
  ];
  const headIndentItems = [];
  for (const opt of indentOptions) {
    const item = document.createElement('div');
    item.className = 'context-menu-item';
    item.dataset.indentSize = String(opt.size);
    item.textContent = opt.label;
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      hideMenus();
      if (onIndentSize) onIndentSize(opt.size, settingsHeadId);
    });
    headMenu.appendChild(item);
    headIndentItems.push(item);
  }

  // Markdown / structure-on-nodes note (no residual Head flags)
  const headStructureNote = document.createElement('div');
  headStructureNote.className = 'context-menu-label';
  headStructureNote.id = 'head-structure-note';
  headStructureNote.style.fontStyle = 'italic';
  headStructureNote.style.opacity = '0.85';
  headStructureNote.style.maxWidth = '220px';
  headStructureNote.style.whiteSpace = 'normal';
  headStructureNote.style.lineHeight = '1.35';
  headStructureNote.textContent =
    'Structure is set on each node (title / content / list types).';
  headMenu.appendChild(headStructureNote);

  document.body.appendChild(headMenu);

  // ── Canvas context menu ──
  const canvasMenu = document.createElement('div');
  canvasMenu.className = 'context-menu';
  canvasMenu.id = 'canvas-context-menu';

  let canvasMenuPos = { x: 0, y: 0 };
  const newNodeItem = document.createElement('div');
  newNodeItem.className = 'context-menu-item';
  newNodeItem.textContent = 'New Node';
  newNodeItem.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onCreateNodeAt) onCreateNodeAt(canvasMenuPos.x, canvasMenuPos.y);
  });
  canvasMenu.appendChild(newNodeItem);

  const newPlanItem = document.createElement('div');
  newPlanItem.className = 'context-menu-item';
  newPlanItem.textContent = 'New Plan';
  newPlanItem.title = 'Create a Plan Node (notes — never included in Document View)';
  newPlanItem.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onCreatePlanAt) onCreatePlanAt(canvasMenuPos.x, canvasMenuPos.y);
  });
  canvasMenu.appendChild(newPlanItem);

  const newHeadItem = document.createElement('div');
  newHeadItem.className = 'context-menu-item';
  newHeadItem.textContent = 'New Head / New File';
  newHeadItem.title = 'Create a Head config node (assembly root)';
  newHeadItem.addEventListener('click', (e) => {
    e.stopPropagation();
    hideMenus();
    if (onCreateHeadAt) onCreateHeadAt(canvasMenuPos.x, canvasMenuPos.y);
  });
  canvasMenu.appendChild(newHeadItem);
  document.body.appendChild(canvasMenu);

  function hideMenus() {
    ctxMenu.style.display = 'none';
    canvasMenu.style.display = 'none';
    headMenu.style.display = 'none';
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('.context-menu, .node-settings-btn')) return;
    hideMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideMenus();
  });

  /**
   * Place a fixed menu at client (x, y), clamped so it stays on-screen.
   * Measures the menu after display so short menus (canvas) and tall menus
   * (node/head) both track the pointer instead of a fixed vertical bias.
   */
  function placeMenu(menu, x, y) {
    const pad = 8;
    menu.style.visibility = 'hidden';
    menu.style.display = 'block';
    menu.style.left = '0px';
    menu.style.top = '0px';
    const rect = menu.getBoundingClientRect();
    const w = rect.width || 180;
    const h = rect.height || 40;
    const left = Math.max(pad, Math.min(x, window.innerWidth - w - pad));
    const top = Math.max(pad, Math.min(y, window.innerHeight - h - pad));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    menu.style.visibility = '';
  }

  function markSpacingActive(spacing) {
    const isSingle = spacing === 'single';
    singleItem.classList.toggle('checked', isSingle);
    doubleItem.classList.toggle('checked', !isSingle);
    headSingle.classList.toggle('checked', isSingle);
    headDouble.classList.toggle('checked', !isSingle);
    singleItem.textContent = isSingle ? '✓ Single spaced' : 'Single spaced';
    doubleItem.textContent = !isSingle ? '✓ Double spaced' : 'Double spaced';
    headSingle.textContent = isSingle ? '✓ Single spaced' : 'Single spaced';
    headDouble.textContent = !isSingle ? '✓ Double spaced' : 'Double spaced';
  }

  function markIndentActive(indentSize) {
    const size = Number(indentSize) || 2;
    for (const item of headIndentItems) {
      const s = Number(item.dataset.indentSize);
      const active = s === size;
      item.classList.toggle('checked', active);
      const base = s === 2 ? '2 spaces' : s === 4 ? '4 spaces' : `${s} spaces`;
      item.textContent = active ? `✓ ${base}` : base;
    }
  }

  function markJsonLayoutActive(layout) {
    const compact = layout === 'compact';
    headLayoutPretty.classList.toggle('checked', !compact);
    headLayoutCompact.classList.toggle('checked', compact);
    headLayoutPretty.textContent = !compact ? '✓ Pretty' : 'Pretty';
    headLayoutCompact.textContent = compact ? '✓ Compact' : 'Compact';
  }

  function markPlainIndentHelpActive(enabled) {
    const on = !!enabled;
    headIndentHelpItem.dataset.enabled = on ? '1' : '';
    headIndentHelpItem.classList.toggle('checked', on);
    headIndentHelpItem.textContent = on
      ? '✓ First-line indent'
      : 'First-line indent';
  }

  /**
   * Show only residual Head controls relevant to the document type (3.5).
   * @param {ReturnType<typeof residualHeadControls>} residual
   */
  function applyHeadMenuVisibility(residual) {
    const show = (el, on) => {
      if (el) el.style.display = on ? 'block' : 'none';
    };
    show(headSpacingTitle, residual.spacing);
    show(headSingle, residual.spacing);
    show(headDouble, residual.spacing);
    show(headIndentHelpItem, residual.plainIndentHelp);
    show(headLayoutTitle, residual.jsonLayout);
    show(headLayoutPretty, residual.jsonLayout);
    show(headLayoutCompact, residual.jsonLayout);
    show(indentTitle, residual.indentSize);
    for (const item of headIndentItems) show(item, residual.indentSize);
    show(headStructureNote, residual.structureOnNodesOnly);

    if (residual.structureOnNodesOnly) {
      headMenuHeading.textContent = 'Markdown';
      headStructureNote.textContent =
        'Structure is set on each node (title / content / list types).';
    } else if (residual.jsonLayout) {
      headMenuHeading.textContent = 'JSON Head settings';
    } else if (residual.spacing) {
      headMenuHeading.textContent = 'Plain Head settings';
    } else if (residual.indentSize && !residual.spacing) {
      headMenuHeading.textContent = 'YAML Head settings';
    } else {
      headMenuHeading.textContent = 'Head settings';
    }
  }

  function showContextMenu(x, y, nodeId, options = {}) {
    canvasMenu.style.display = 'none';
    headMenu.style.display = 'none';
    contextNodeId = nodeId;
    if (shell) {
      shell.setContext(nodeId, options.selectedIds || [nodeId]);
    }
    settingsHeadId = options.isHead ? nodeId : null;

    const count = options.selectionCount || 1;
    const isContainer = !!options.isContainer;
    const isChild = !!options.isChild;
    const applyIndentation = options.applyIndentation !== false;
    const isPlan = !!options.isPlan;
    const hasPlan = !!options.hasPlan || isPlan;
    const headCount =
      typeof options.headCount === 'number'
        ? options.headCount
        : options.hasHead || options.isHead
          ? 1
          : 0;

    // "Set as active" only for an existing non-active Head (no promote-to-Head)
    const setActiveItem = ctxMenu.querySelector('#ctx-set-active');
    if (setActiveItem) {
      const showSetActive =
        count === 1 && !!options.isHead && !options.isActiveHead;
      setActiveItem.style.display = showSetActive ? 'block' : 'none';
      if (showSetActive) {
        setActiveItem.style.opacity = '1';
        setActiveItem.style.pointerEvents = '';
        setActiveItem.title = 'Make this Head the active assembly root';
      }
    }

    // Container flag — document-layer only (Group mints Plan containers)
    const setContainerItem = ctxMenu.querySelector('#ctx-set-container');
    const unsetContainerItem = ctxMenu.querySelector('#ctx-unset-container');
    if (setContainerItem) {
      const show = count === 1 && !isContainer && !isPlan;
      setContainerItem.style.display = show ? 'block' : 'none';
      setContainerItem.title = 'Mark this node as a structural container';
    }
    if (unsetContainerItem) {
      const show =
        count === 1 && isContainer && !isPlan && !options.isHead;
      unsetContainerItem.style.display = show ? 'block' : 'none';
      unsetContainerItem.title =
        'Remove container flag (children move to parent / root)';
    }

    // Remove from container — only when the primary node is a child
    const removeChildItem = ctxMenu.querySelector('#ctx-remove-from-container');
    if (removeChildItem) {
      removeChildItem.style.display = isChild ? 'block' : 'none';
      removeChildItem.title =
        'Detach from parent container (also: Shift+drag outside the container, then release)';
    }

    // Apply indentation toggle (containers only, single)
    const indentItem = ctxMenu.querySelector('#ctx-apply-indent');
    if (indentItem) {
      const show = count === 1 && isContainer;
      indentItem.style.display = show ? 'block' : 'none';
      indentItem.textContent = applyIndentation
        ? '✓ Apply indentation'
        : 'Apply indentation';
      indentItem.title =
        'When on, this container contributes indentation in Document View (assembly)';
    }

    // JSON {} ↔ [] secondary path (primary: on-node Object/Array selector, 3.11)
    const jsonArrayItem = ctxMenu.querySelector('#ctx-json-array');
    const activeDocType = (options.activeDocumentType || 'plain')
      .toString()
      .toLowerCase();
    if (jsonArrayItem) {
      const showJson =
        count === 1 && activeDocType === 'json' && !options.isHead && !isPlan;
      jsonArrayItem.style.display = showJson ? 'block' : 'none';
      const isArr = !!options.jsonIsArray;
      jsonArrayItem.textContent = isArr
        ? 'Swap to object {}'
        : 'Swap to array []';
      jsonArrayItem.title =
        'Secondary: same as the Object/Array selector on the node (node.settings.jsonIsArray)';
      jsonArrayItem.classList.toggle('checked', isArr);
    }

    // YAML mapping ↔ sequence secondary path (primary: on-node selector, 3.12)
    const yamlSeqItem = ctxMenu.querySelector('#ctx-yaml-sequence');
    if (yamlSeqItem) {
      const showYaml =
        count === 1 &&
        !options.isHead &&
        !isPlan &&
        (activeDocType === 'yaml' || activeDocType === 'yml');
      yamlSeqItem.style.display = showYaml ? 'block' : 'none';
      const isSeq = !!options.yamlIsSequence;
      yamlSeqItem.textContent = isSeq
        ? 'Swap to mapping'
        : 'Swap to sequence';
      yamlSeqItem.title =
        'Secondary: same as the Mapping/Sequence selector on the node (node.settings.yamlIsSequence)';
      yamlSeqItem.classList.toggle('checked', isSeq);
    }

    // Reset size — any node
    const resetSizeItem = ctxMenu.querySelector('#ctx-reset-size');
    if (resetSizeItem) {
      resetSizeItem.style.display = count === 1 ? 'block' : 'none';
      resetSizeItem.title =
        'Reset width/height to default (or fit container to children)';
    }

    const groupItem = ctxMenu.querySelector('#ctx-group');
    const documentCount = Math.max(0, count - (options.planCount || (hasPlan ? 1 : 0)));
    if (groupItem) {
      const planCount = Number(options.planCount);
      const plans =
        Number.isFinite(planCount) && planCount >= 0
          ? planCount
          : hasPlan
            ? 1
            : 0;
      const showPlanGroup = documentCount === 0 && plans >= 1 && headCount === 0;
      const showGroup =
        (documentCount >= 1 && headCount === 0) || showPlanGroup;
      groupItem.style.display = showGroup ? 'block' : 'none';
      if (showPlanGroup) {
        groupItem.textContent = plans > 1 ? `Group (${plans})` : 'Group';
        groupItem.title = 'Wrap Plan Nodes in a Plan container';
      } else {
        groupItem.textContent =
          documentCount > 1 ? `Group (${documentCount})` : 'Group';
        groupItem.title =
          'Wrap document nodes in a Group container (Plans ignored)';
      }
    }
    const toFileItem = ctxMenu.querySelector('#ctx-to-file');
    if (toFileItem) {
      const showToFile = documentCount >= 1 && headCount <= 1;
      toFileItem.style.display = showToFile ? 'block' : 'none';
      toFileItem.textContent =
        documentCount > 1 ? `To File (${documentCount})` : 'To File';
      toFileItem.title =
        headCount === 1
          ? 'Make this Head a File and nest the selection inside it'
          : 'Wrap selection in a new File (Head container) and activate it';
    }

    const connectItem = ctxMenu.querySelector('#ctx-connect');
    const connectOrderItem = ctxMenu.querySelector('#ctx-connect-order');
    const connectSpatialItem = ctxMenu.querySelector('#ctx-connect-spatial');
    const attachItem = ctxMenu.querySelector('#ctx-attach');
    const linkItem = ctxMenu.querySelector('#ctx-link');
    const copyPackageItem = ctxMenu.querySelector('#ctx-copy-package');
    const downloadPackageItem = ctxMenu.querySelector('#ctx-download-package');
    const disconnectItem = ctxMenu.querySelector('#ctx-disconnect');

    // Quick-connect: 2+ selected document nodes (for exactly 2: first → second)
    if (connectItem) {
      connectItem.style.display = count === 2 && !hasPlan ? 'block' : 'none';
      connectItem.textContent = 'Connect';
      connectItem.title = 'Connect first selected → second selected';
    }
    // Chain by selection order
    if (connectOrderItem) {
      connectOrderItem.style.display = count >= 2 && !hasPlan ? 'block' : 'none';
      connectOrderItem.textContent =
        count === 2 ? 'Connect in selection order' : `Connect in selection order (${count})`;
    }
    // Spatial chain
    if (connectSpatialItem) {
      connectSpatialItem.style.display = count >= 2 && !hasPlan ? 'block' : 'none';
      connectSpatialItem.textContent =
        count === 2 ? 'Connect by position' : `Connect by position (${count})`;
    }
    if (attachItem) {
      const loose = Number(options.loosePlanCount);
      const loosePlans =
        Number.isFinite(loose) && loose >= 0
          ? loose
          : Number.isFinite(Number(options.planCount))
            ? Number(options.planCount)
            : hasPlan
              ? 1
              : 0;
      const mixed = count >= 2 && loosePlans >= 1 && !!options.hasDocument;
      attachItem.style.display = mixed ? 'block' : 'none';
      attachItem.textContent = count === 2 ? 'Attach Plan' : `Attach Plans (${count})`;
      attachItem.title = 'Attach selected Plans to selected document nodes';
    }
    if (linkItem) {
      const loose = Number(options.loosePlanCount);
      const planCount = Number(options.planCount);
      const plans =
        Number.isFinite(loose) && loose >= 0
          ? loose
          : Number.isFinite(planCount) && planCount >= 0
            ? planCount
            : hasPlan
              ? count
              : 0;
      linkItem.style.display = plans >= 2 ? 'block' : 'none';
      linkItem.textContent = plans === 2 ? 'Link Plans' : `Link Plans (${plans})`;
      linkItem.title = 'Link selected Plans to each other (does not affect Document View)';
    }
    if (copyPackageItem) {
      copyPackageItem.style.display = !isPlan ? 'block' : 'none';
      copyPackageItem.title =
        'Copy a plain-text package of this document node (same text as Package View)';
    }
    if (downloadPackageItem) {
      downloadPackageItem.style.display = !isPlan ? 'block' : 'none';
      downloadPackageItem.title =
        'Download a plain-text package of this document node (same text as Package View)';
    }
    // Bulk selection actions: always available when the menu opens on a node
    // (selection is non-empty). Labels reflect multi-select size.
    if (disconnectItem) {
      disconnectItem.style.display = count >= 1 ? 'block' : 'none';
      disconnectItem.textContent =
        count > 1
          ? `Disconnect external edges (${count})`
          : 'Disconnect external edges';
      disconnectItem.title =
        'Remove only edges between selected and unselected nodes; keep links inside the selection';
    }

    const dupItem = ctxMenu.querySelector('#ctx-duplicate');
    if (dupItem) {
      dupItem.style.display = count >= 1 ? 'block' : 'none';
      dupItem.textContent = count > 1 ? `Duplicate (${count})` : 'Duplicate';
      dupItem.title =
        count > 1
          ? `Duplicate all ${count} selected nodes (relative layout preserved)`
          : 'Duplicate this node';
    }
    const delItem = ctxMenu.querySelector('#ctx-delete');
    if (delItem) {
      delItem.style.display = count >= 1 ? 'block' : 'none';
      delItem.textContent = count > 1 ? `Delete (${count})` : 'Delete';
      delItem.title =
        count > 1
          ? `Delete all ${count} selected nodes and their connections`
          : 'Delete this node';
    }

    // Head residual spacing only for Plain Heads (also on Head chrome / gear)
    const headDocType = options.headDocumentType || options.documentType || 'plain';
    const headResidual = residualHeadControls(headDocType);
    const showSpacing =
      !!options.isHead && count === 1 && headResidual.spacing;
    spacingSep.style.display = showSpacing ? 'block' : 'none';
    spacingLabel.style.display = showSpacing ? 'block' : 'none';
    singleItem.style.display = showSpacing ? 'block' : 'none';
    doubleItem.style.display = showSpacing ? 'block' : 'none';
    if (showSpacing) markSpacingActive(options.codeSpacing || 'double');

    placeMenu(ctxMenu, x, y);
  }

  /**
   * Head gear menu: residual type-filtered assembly settings (3.5).
   * Structure flags (object/array, mapping/sequence, MD types) are on-node.
   * @param {number} clientX
   * @param {number} clientY
   * @param {{
   *   spacing?: string,
   *   indentSize?: number,
   *   headId?: string,
   *   documentType?: string,
   *   plainIndentHelp?: boolean,
   *   jsonLayout?: string
   * }|string} [opts]
   *        string form is legacy spacing-only call
   */
  function showHeadSettings(clientX, clientY, opts = 'double') {
    ctxMenu.style.display = 'none';
    canvasMenu.style.display = 'none';
    let spacing = 'double';
    let indentSize = 2;
    let documentType = 'plain';
    let plainIndentHelp = false;
    let jsonLayout = 'pretty';
    if (typeof opts === 'string') {
      spacing = opts;
    } else if (opts && typeof opts === 'object') {
      spacing = opts.spacing === 'single' ? 'single' : 'double';
      indentSize =
        Number.isFinite(opts.indentSize) && opts.indentSize >= 0
          ? Math.floor(opts.indentSize)
          : 2;
      settingsHeadId = opts.headId || settingsHeadId;
      documentType = opts.documentType || 'plain';
      plainIndentHelp = opts.plainIndentHelp === true;
      jsonLayout =
        String(opts.jsonLayout || '').toLowerCase() === 'compact'
          ? 'compact'
          : 'pretty';
    }
    const residual = residualHeadControls(documentType);
    applyHeadMenuVisibility(residual);
    if (residual.spacing) markSpacingActive(spacing);
    if (residual.plainIndentHelp) markPlainIndentHelpActive(plainIndentHelp);
    if (residual.jsonLayout) markJsonLayoutActive(jsonLayout);
    if (residual.indentSize) markIndentActive(indentSize);
    placeMenu(headMenu, clientX, clientY);
  }

  function showCanvasContextMenu(clientX, clientY, canvasX, canvasY) {
    ctxMenu.style.display = 'none';
    headMenu.style.display = 'none';
    canvasMenuPos = { x: canvasX, y: canvasY };
    placeMenu(canvasMenu, clientX, clientY);
  }

  if (shell) {
    shell.bindMenus({
      showContextMenu,
      showHeadSettings,
      showCanvasContextMenu,
      hideContextMenus: hideMenus
    });
  }

  return {
    setFileName(name) {
      tab.textContent = name || 'untitled';
      nameInput.value = name || 'untitled';
    },
    /**
     * Ephemeral one-off status text (legacy). Prefer setDiskStatus for trust chrome.
     * @param {string} text
     * @param {'muted'|'ok'|'warn'|'error'} [tone]
     */
    setSaveStatus(text, tone = 'muted') {
      saveStatus.textContent = text || '';
      saveStatus.style.color = STATUS_TONES[tone] || STATUS_TONES.muted;
      if (text) {
        saveStatus.title = text;
      } else {
        saveStatus.title =
          'Disk save status (project file). Browser autosave is separate and does not replace Save.';
      }
    },
    /**
     * Disk trust chrome from session describeDiskStatus / getDiskStatusLabel.
     * @param {{ text: string, tone?: string }} label
     */
    setDiskStatus(label) {
      const text = (label && label.text) || '';
      const tone = (label && label.tone) || 'muted';
      saveStatus.textContent = text;
      saveStatus.style.color = STATUS_TONES[tone] || STATUS_TONES.muted;
      const detail =
        tone === 'error'
          ? 'Last Save failed. Use Save to retry or pick another location.'
          : tone === 'warn'
            ? 'Project has changes not written to a project file yet. Use Save.'
            : tone === 'ok'
              ? 'Project file on disk matches the last successful Save.'
              : 'No project file on disk for this session yet. Use Save. (Browser autosave is separate.)';
      saveStatus.title = text ? `${text} — ${detail}` : detail;
    },
    /**
     * Enable/disable Undo and Redo from session history stacks.
     * @param {{ canUndo?: boolean, canRedo?: boolean }} avail
     */
    setHistoryAvailability(avail = {}) {
      undoBtn.disabled = !avail.canUndo;
      redoBtn.disabled = !avail.canRedo;
    },
    /**
     * Pressed state for the Show plans toggle.
     * @param {boolean} visible
     */
    setPlansVisible(visible) {
      plansBtn.classList.toggle('active', !!visible);
    },
    /**
     * Pressed state for Document View / Package View. Exclusive.
     * @param {'hidden'|'document'|'package'} mode
     */
    setSidePanelMode(mode) {
      const pressed = sidePanelButtonActive(mode);
      toggleBtn.classList.toggle('active', pressed.document);
      packageBtn.classList.toggle('active', pressed.package);
    },
    hideMenus,
    showContextMenu,
    showHeadSettings,
    showCanvasContextMenu
  };
}
