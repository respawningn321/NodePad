/**
 * NodePad — Main Entry Point
 * Visual node-based document organizer (v0.1)
 * Pure HTML/CSS/JS — Zero Dependencies
 */

import { snapToGrid, getSidePanel, SIDE_PANEL_PACKAGE } from './model/project.js';
import {
  initFileStore,
  saveProjectToDisk,
  saveProjectAsToDisk,
  loadProjectFromDisk,
  loadRecentProject,
  persistBoundFileAsRecent,
  clearFileBinding,
  getBoundFileName,
  hasBoundFile,
  overwriteBoundProject
} from './model/fileStore.js';
import {
  exportActiveDocument,
  copyActiveDocument
} from './model/documentExport.js';
import { copyPackage, downloadPackage } from './model/packageText.js';
import {
  isLiveTransportConfigured,
  readProjectTransport,
  testTransportConnection
} from './model/mailTransport.js';
import { isHeadNode } from './model/node.js';
import { isContextLayerNode } from './model/layers.js';
import { getReachableNodes } from './model/assembler.js';
import {
  getState,
  getSelected,
  getSelectedIds,
  getEditing,
  getEditingField,
  selectNode,
  setSelection,
  saveName,
  newProject,
  loadIntoState,
  tryRestoreAutosave,
  flushAutosave,
  setDiskAutosave,
  startEditing,
  stopEditing,
  markDirty,
  getDiskStatus,
  getDiskStatusLabel,
  markDiskSaved,
  markDiskSaveFailed,
  shouldConfirmNewProject,
  undo,
  redo,
  getHistoryAvailability
} from './session/store.js';
import {
  addNode,
  addPlan,
  doDeleteNode,
  doDuplicateNode,
  doDuplicateSelected,
  doDeleteSelected,
  doDisconnectSelection,
  doDeleteEdge,
  tryConnect,
  tryAttachSelection,
  tryLinkSelection,
  tryConnectChain,
  sortIdsSpatially,
  doCreateNextConnectedNode
} from './session/graphCommands.js';
import {
  doToggleCollapse,
  finishExpandLayout,
  doSetAsContainer,
  doToggleApplyIndentation,
  doGroupSelection,
  doSelectionToFile,
  doRemoveFromContainer,
  doResetNodeSize
} from './session/hierarchyCommands.js';
import {
  doSetActiveHead,
  doCreateHead,
  openTab,
  closeTab,
  toggleCodeView,
  togglePackageView,
  toggleContextLayerVisible,
  setContextLayerVisible,
  updateNodeField,
  setCodeViewOpen,
  setCodeSpacing,
  setIndentSize,
  setDocumentType,
  setPlainIndentHelp,
  setJsonLayout,
  setCodeLanguage,
  toggleJsonIsArray,
  toggleYamlIsSequence,
  setJsonIsArray,
  setYamlIsSequence,
  setTitleType,
  setContentType,
  setContainerType,
  setPlainEmitHeading,
  getDocumentType,
  getJsonIsArray,
  getYamlIsSequence,
  getHeadAssemblySettings,
  setSidePanel
} from './session/documentCommands.js';
import {
  setProjectTransport,
  rememberLastPackage,
  pastePackageReply,
  sendSelectedPackage,
  resendSelectedPackage,
  acceptPackageReply,
  rejectSelectedReply,
  getPackageTabs,
  dismissPackageTab
} from './session/mailCommands.js';
import { createAppShell } from './appShell.js';
import {
  showToast,
  toastDuplicateResult,
  toastDeleteResult,
  messageForGroup,
  messageForSelectionToFile,
  messageForDisconnect,
  messageForSetActiveHead,
  messageForConnect,
  messageForAttach,
  messageForLink,
  messageForPackage,
  messageForPasteReply,
  messageForSendPackage,
  messageForAcceptReply,
  messageForRejectReply,
  messageForResendPackage,
  messageForTestTransport,
  messageForExportDocument,
  messageForCopyDocument,
  messageForFrame
} from './view/toast.js';
import { createShortcutsPanel } from './view/shortcuts.js';
import { createSettingsPanel } from './view/settings.js';
import { createEmptyStateCard } from './view/emptyState.js';
import {
  readAppSettings,
  writeAppSettings,
  rememberRecentProject
} from './model/appSettings.js';
import { shouldPromptUnload } from './session/diskStatus.js';
import {
  initCanvas,
  clientToCanvas,
  setViewport,
  getViewport,
  getCanvasSize
} from './view/canvas.js';
import { computeFrame } from './view/viewportFrame.js';
import {
  initNodeView,
  renderAllNodes,
  updateSelectionStyles,
  updateDocumentViewFocus
} from './view/nodeView.js';
import { initConnectionLayer, renderEdges, setPcbRouting } from './view/connectionLayer.js';
import {
  initCodeView,
  showSidePanel,
  updateCodeView
} from './view/codeView.js';
import { getDocumentViewFocusId } from './view/documentView.js';
import { initUI } from './view/ui.js';
import {
  initPointerInteractions,
  startNodeResize
} from './interaction/pointer.js';
import { initKeyboard } from './interaction/keyboard.js';

/** Composition-root session: chrome callbacks + context menus (ticket 03). */
const appShell = createAppShell();

// ── Render scheduling (ticket 4.6) ─────────────────────
/** Debounce Document View assembly while typing (~keystroke thrash). */
const CODE_VIEW_DEBOUNCE_MS = 120;
let codeViewTimer = null;
/** Coalesce edge SVG rebuilds to one per animation frame during light updates. */
let edgesRaf = null;

function codeViewOpts(project, extra = {}) {
  return {
    selectedId: getSelected(),
    liveConfigured: isLiveTransportConfigured(readProjectTransport(project)),
    packageTabs: getPackageTabs(getSelected()),
    ...extra
  };
}

function scheduleCodeViewUpdate() {
  if (codeViewTimer) clearTimeout(codeViewTimer);
  codeViewTimer = setTimeout(() => {
    codeViewTimer = null;
    updateCodeView(getState(), codeViewOpts(getState()));
  }, CODE_VIEW_DEBOUNCE_MS);
}

function flushCodeViewUpdate(project, reachable) {
  if (codeViewTimer) {
    clearTimeout(codeViewTimer);
    codeViewTimer = null;
  }
  updateCodeView(
    project,
    codeViewOpts(project, reachable ? { reachable } : {})
  );
}

function syncSidePanel(project = getState()) {
  const mode = getSidePanel(project);
  showSidePanel(mode);
  updateCodeView(project, codeViewOpts(project));
  if (saveChrome && saveChrome.setSidePanelMode) {
    saveChrome.setSidePanelMode(mode);
  }
}

/** Package View follows the selected document node without a full canvas rebuild. */
function refreshPackagePreview() {
  const project = getState();
  if (getSidePanel(project) !== SIDE_PANEL_PACKAGE) return;
  flushCodeViewUpdate(project);
}

function scheduleEdgesRender() {
  if (edgesRaf != null) return;
  edgesRaf = requestAnimationFrame(() => {
    edgesRaf = null;
    renderEdges(getState());
  });
}

/** Top-bar chrome (disk status + history) — set after initUI. */
let saveChrome = null;
/** First-run card — set after canvas host exists. */
let emptyStateCard = null;
/** Settings panel — set after chrome exists. */
let settingsPanel = null;

function refreshDiskStatus() {
  if (!saveChrome) return;
  saveChrome.setDiskStatus(getDiskStatusLabel());
}

function refreshHistoryChrome() {
  if (!saveChrome || !saveChrome.setHistoryAvailability) return;
  saveChrome.setHistoryAvailability(getHistoryAvailability());
}

function refreshTopChrome() {
  refreshDiskStatus();
  refreshHistoryChrome();
  const project = getState();
  if (saveChrome && saveChrome.setPlansVisible) {
    saveChrome.setPlansVisible(project.contextLayerVisible === true);
  }
  if (saveChrome && saveChrome.setSidePanelMode) {
    saveChrome.setSidePanelMode(getSidePanel(project));
  }
  if (settingsPanel && settingsPanel.sync) settingsPanel.sync();
}

// ── Render ─────────────────────────────────────────────
function renderAll() {
  const project = getState();
  const vp = getViewport();
  project.viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };

  // One reachability pass shared by nodes, edges, and Document View (4.6)
  const reachable = getReachableNodes(project);
  const prefs = readAppSettings();
  document.querySelector('.canvas-wrapper')?.classList.toggle(
    'always-show-flow-ports',
    prefs.alwaysShowFlowPorts === true
  );
  setPcbRouting(prefs.pcbRouting === true);
  renderAllNodes(
    project,
    getSelectedIds(),
    getEditing(),
    getEditingField(),
    reachable,
    {
      showAssemblyIndex: prefs.showAssemblyIndex === true,
      dvFocusId: getDocumentViewFocusId()
    }
  );
  // Cancel pending light edge frame; full render wins
  if (edgesRaf != null) {
    cancelAnimationFrame(edgesRaf);
    edgesRaf = null;
  }
  renderEdges(project, reachable);
  flushCodeViewUpdate(project, reachable);
  refreshTopChrome();
  if (emptyStateCard) emptyStateCard.sync(project.nodes.length);
}

function reportChainResult(result) {
  if (!result) return;
  if (result.created > 0 && result.skipped.length === 0) {
    showToast(
      result.created === 1
        ? 'Connected 1 link'
        : `Connected ${result.created} links`
    );
    return;
  }
  if (result.created > 0) {
    const first = result.skipped[0];
    showToast(
      `Connected ${result.created}; skipped ${result.skipped.length}` +
        (first?.reason ? ` (${first.reason})` : '')
    );
    return;
  }
  if (result.skipped.length) {
    showToast(result.skipped[0].reason || 'Could not connect');
  }
}

/**
 * Light update after in-place content edits (no full node DOM rebuild).
 * Edges: rAF-coalesced. Document View: debounced while typing.
 */
function renderLight() {
  scheduleEdgesRender();
  scheduleCodeViewUpdate();
}

function handleToggleCollapse(nodeId) {
  const result = doToggleCollapse(nodeId);
  renderAll();
  if (result.expanded) {
    // Measure expanded height from DOM, push neighbors, re-render
    finishExpandLayout(nodeId);
    renderAll();
  }
}

// ── Init ───────────────────────────────────────────────
async function init() {
  // Restore autosaved work before building UI (never block boot on bad save)
  try {
    tryRestoreAutosave();
  } catch (err) {
    console.warn('Autosave restore failed, starting empty:', err);
  }

  // Restore remembered projects folder (File System Access)
  try {
    await initFileStore();
  } catch (err) {
    console.warn('File store init failed:', err);
  }

  // DOM layout root (not the app-shell session object)
  const layoutRoot = document.createElement('div');
  layoutRoot.id = 'app-shell';
  layoutRoot.style.cssText =
    'display: flex; flex-direction: column; height: 100vh; width: 100vw; overflow: hidden;';

  const main = document.createElement('div');
  main.id = 'main-area';
  main.style.cssText = `
    display: flex;
    flex: 1;
    margin-left: 48px;
    margin-top: var(--top-bar-height, 40px);
    overflow: hidden;
    min-height: 0;
  `;

  const canvasContainer = document.createElement('div');
  canvasContainer.id = 'canvas-container';
  canvasContainer.style.cssText = `
    flex: 1;
    position: relative;
    overflow: hidden;
    background: #1A1B26;
    min-width: 0;
    cursor: default;
  `;

  const wrapperEl = document.createElement('div');
  wrapperEl.className = 'canvas-wrapper';
  wrapperEl.style.cssText = `
    position: absolute;
    top: 0;
    left: 0;
    width: 10000px;
    height: 10000px;
    transform-origin: 0 0;
  `;

  const gridEl = document.createElement('div');
  gridEl.className = 'canvas-grid';
  gridEl.style.cssText = `
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-image:
      linear-gradient(rgba(65, 72, 104, 0.15) 1px, transparent 1px),
      linear-gradient(90deg, rgba(65, 72, 104, 0.15) 1px, transparent 1px);
    background-size: 20px 20px;
    background-position: 0 0;
    pointer-events: none;
    z-index: 0;
  `;

  const svgOverlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svgOverlay.classList.add('connection-layer');
  wrapperEl.appendChild(svgOverlay);

  canvasContainer.appendChild(gridEl);
  canvasContainer.appendChild(wrapperEl);

  function canvasCenter() {
    const rect = canvasContainer.getBoundingClientRect();
    return clientToCanvas(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2
    );
  }

  emptyStateCard = createEmptyStateCard({
    onCreateHead() {
      const center = canvasCenter();
      doCreateHead(snapToGrid(center.x - 160), snapToGrid(center.y - 80), '', true);
      showToast('New Head created');
      renderAll();
    },
    onOpenDocumentView() {
      setCodeViewOpen(true);
      syncSidePanel();
    }
  });
  emptyStateCard.sync(getState().nodes.length);
  canvasContainer.appendChild(emptyStateCard.el);

  main.appendChild(canvasContainer);
  layoutRoot.appendChild(main);
  document.body.appendChild(layoutRoot);

  let viewportSaveTimer = null;
  initCanvas(canvasContainer, wrapperEl, gridEl, (vp) => {
    getState().viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
    // Debounce viewport autosave while panning/zooming
    if (viewportSaveTimer) clearTimeout(viewportSaveTimer);
    viewportSaveTimer = setTimeout(() => markDirty(), 400);
  });

  initConnectionLayer(wrapperEl, (edgeId) => {
    appShell.edgeClick(edgeId);
  });

  initNodeView(wrapperEl, {
    onToggleCollapse: handleToggleCollapse,
    onTitleChange(nodeId, value) {
      updateNodeField(nodeId, 'title', value);
      // Debounce assembly — title edits are keystroke-heavy (4.6)
      scheduleCodeViewUpdate();
    },
    onContentChange(nodeId, value) {
      updateNodeField(nodeId, 'content', value);
      const nodeEl = wrapperEl.querySelector(`[data-node-id="${nodeId}"] > .node`);
      const node = getState().nodes.find(n => n.id === nodeId);
      if (node && nodeEl && !node.collapsed) {
        node.height = nodeEl.offsetHeight;
      }
      // Edges rAF + Document View debounced (no full node rebuild)
      renderLight();
    },
    // Selection / multi-select is owned by pointer.js (Ctrl+click, marquee, etc.)
    onNodeMouseDown() {},
    onNodeContext(nodeId, e) {
      // Keep multi-select if right-clicking an already-selected node;
      // make the right-clicked node primary (last in selection order).
      const current = getSelectedIds();
      if (!current.includes(nodeId)) {
        selectNode(nodeId);
      } else {
        setSelection([...current.filter(id => id !== nodeId), nodeId]);
      }
      if (appShell.showContextMenu) {
        const project = getState();
        const ids = getSelectedIds();
        const ctxNode = project.nodes.find(n => n.id === nodeId);
        appShell.showContextMenu(e.clientX, e.clientY, nodeId, {
          isHead: isHeadNode(project, nodeId),
          isActiveHead: project.activeHeadId === nodeId,
          isPlan: isContextLayerNode(ctxNode),
          hasPlan: ids.some(id =>
            isContextLayerNode(project.nodes.find(n => n.id === id))
          ),
          planCount: ids.filter(id =>
            isContextLayerNode(project.nodes.find(n => n.id === id))
          ).length,
          loosePlanCount: ids.filter(id => {
            const n = project.nodes.find(node => node.id === id);
            return n && isContextLayerNode(n) && !n.parentId;
          }).length,
          hasDocument: ids.some(id => {
            const n = project.nodes.find(node => node.id === id);
            return n && !isContextLayerNode(n);
          }),
          headCount: ids.filter(id => isHeadNode(project, id)).length,
          isContainer: !!(ctxNode && ctxNode.isContainer),
          isChild: !!(ctxNode && ctxNode.parentId),
          applyIndentation: ctxNode ? ctxNode.applyIndentation !== false : true,
          codeSpacing: getHeadAssemblySettings(nodeId).codeSpacing,
          activeDocumentType: getDocumentType(project.activeHeadId),
          // Head's own type for residual spacing (plain only); not active type
          headDocumentType: isHeadNode(project, nodeId)
            ? getDocumentType(nodeId)
            : null,
          jsonIsArray: getJsonIsArray(nodeId),
          yamlIsSequence: getYamlIsSequence(nodeId),
          selectionCount: ids.length,
          selectedIds: ids
        });
      }
      // Light style update only — full re-render would be wasteful for a menu open
      updateSelectionStyles(getSelectedIds());
      refreshPackagePreview();
    },
    onStartEdit(nodeId, field = 'body') {
      startEditing(nodeId, field);
      renderAll();
    },
    onStopEdit() {
      stopEditing();
      renderAll();
    },
    // Ctrl/Cmd+Enter while typing in a node field (ticket 4.15)
    onCreateNextConnected(nodeId) {
      if (!nodeId) return;
      const result = doCreateNextConnectedNode(nodeId);
      if (result.ok) {
        // Drop sticky focus from the old contenteditable before rebuild
        if (document.activeElement && document.activeElement.blur) {
          document.activeElement.blur();
        }
        renderAll();
      } else if (result.reason) {
        showToast(result.reason);
      }
    },
    onHeadSettings(nodeId, e) {
      selectNode(nodeId);
      if (appShell.showHeadSettings) {
        const settings = getHeadAssemblySettings(nodeId);
        appShell.showHeadSettings(e.clientX, e.clientY, {
          headId: nodeId,
          documentType: getDocumentType(nodeId),
          spacing: settings.codeSpacing,
          indentSize: settings.indentSize,
          plainIndentHelp: settings.plainIndentHelp,
          jsonLayout: settings.jsonLayout
        });
      }
    },
    // Inline Head structure controls (3.6)
    onDocumentType(nodeId, type) {
      if (setDocumentType(type, nodeId) != null) renderAll();
    },
    onCodeSpacing(nodeId, mode) {
      setCodeSpacing(mode, nodeId);
      renderAll();
    },
    onPlainIndentHelp(nodeId, enabled) {
      if (setPlainIndentHelp(enabled, nodeId) != null) renderAll();
    },
    onJsonLayout(nodeId, layout) {
      if (setJsonLayout(layout, nodeId) != null) renderAll();
    },
    onIndentSize(nodeId, size) {
      setIndentSize(size, nodeId);
      renderAll();
    },
    onCodeLanguage(nodeId, language) {
      if (setCodeLanguage(language, nodeId) != null) renderAll();
    },
    // Markdown per-node types (independent)
    onTitleType(nodeId, titleType) {
      if (setTitleType(nodeId, titleType) != null) renderAll();
    },
    onContentType(nodeId, contentType) {
      if (setContentType(nodeId, contentType) != null) renderAll();
    },
    onContainerType(nodeId, containerType) {
      if (setContainerType(nodeId, containerType) != null) renderAll();
    },
    onPlainEmitHeading(nodeId, emitHeading) {
      if (setPlainEmitHeading(nodeId, emitHeading) != null) renderAll();
    },
    // JSON / YAML always-visible structural selectors (3.11 / 3.12)
    onJsonStructure(nodeId, isArray) {
      if (setJsonIsArray(nodeId, isArray) != null) renderAll();
    },
    onYamlStructure(nodeId, isSequence) {
      if (setYamlIsSequence(nodeId, isSequence) != null) renderAll();
    },
    onResizeStart(nodeId, e) {
      startNodeResize(nodeId, e);
    },
    onPendingReview(nodeId) {
      if (nodeId) selectNode(nodeId);
      setSidePanel(SIDE_PANEL_PACKAGE);
      renderAll();
    }
  });

  const codePanel = initCodeView({
    onSelectTab(headId) {
      if (doSetActiveHead(headId)) renderAll();
    },
    onCloseTab(headId) {
      if (closeTab(headId)) renderAll();
    },
    onSelectPackageTab(nodeId) {
      if (nodeId) selectNode(nodeId);
      renderAll();
    },
    onClosePackageTab(nodeId) {
      dismissPackageTab(nodeId);
      refreshPackagePreview();
    },
    document: {
      onExportDocument() {
        handleExportDocument();
      },
      onCopyDocument() {
        handleCopyDocument();
      },
      onSlotChange(nodeId, field, value) {
        updateNodeField(nodeId, field, value);
        const nodeRoot = wrapperEl.querySelector(`[data-node-id="${nodeId}"]`);
        if (nodeRoot) {
          const el =
            field === 'title'
              ? nodeRoot.querySelector('.node-title, .head-title-edit')
              : nodeRoot.querySelector('.node-body');
          if (el && el !== document.activeElement && (el.textContent || '') !== value) {
            el.textContent = value;
          }
        }
        // Slot editor is the source — do not rebuild Document View (caret).
        scheduleEdgesRender();
      },
      onSlotFocus(nodeId) {
        updateDocumentViewFocus(nodeId);
      },
      structureActions: {
        onDocumentType(nodeId, type) {
          if (setDocumentType(type, nodeId) != null) renderAll();
        },
        onCodeSpacing(nodeId, mode) {
          setCodeSpacing(mode, nodeId);
          renderAll();
        },
        onPlainIndentHelp(nodeId, enabled) {
          if (setPlainIndentHelp(enabled, nodeId) != null) renderAll();
        },
        onJsonLayout(nodeId, layout) {
          if (setJsonLayout(layout, nodeId) != null) renderAll();
        },
        onIndentSize(nodeId, size) {
          setIndentSize(size, nodeId);
          renderAll();
        },
        onCodeLanguage(nodeId, language) {
          if (setCodeLanguage(language, nodeId) != null) renderAll();
        },
        onTitleType(nodeId, titleType) {
          if (setTitleType(nodeId, titleType) != null) renderAll();
        },
        onContentType(nodeId, contentType) {
          if (setContentType(nodeId, contentType) != null) renderAll();
        },
        onContainerType(nodeId, containerType) {
          if (setContainerType(nodeId, containerType) != null) renderAll();
        },
        onPlainEmitHeading(nodeId, emitHeading) {
          if (setPlainEmitHeading(nodeId, emitHeading) != null) renderAll();
        },
        onJsonStructure(nodeId, isArray) {
          if (setJsonIsArray(nodeId, isArray) != null) renderAll();
        },
        onYamlStructure(nodeId, isSequence) {
          if (setYamlIsSequence(nodeId, isSequence) != null) renderAll();
        }
      }
    },
    package: {
      onCopyPackage() {
        handleCopyPackage();
      },
      onPasteReply() {
        handlePasteReply();
      },
      onSendPackage(opts) {
        handleSendPackage(opts);
      },
      onAcceptReply(draft) {
        handleAcceptReply(draft);
      },
      onRejectReply() {
        handleRejectReply();
      },
      onResendPackage(opts) {
        handleResendPackage(opts);
      }
    }
  });
  main.appendChild(codePanel);

  const shortcutsPanel = createShortcutsPanel();
  document.body.appendChild(shortcutsPanel.el);

  setDiskAutosave({
    isAvailable: hasBoundFile,
    write: overwriteBoundProject,
    onSaved() {
      refreshTopChrome();
    },
    onFailed() {
      refreshTopChrome();
    }
  });

  settingsPanel = createSettingsPanel({
    getState() {
      const prefs = readAppSettings();
      const project = getState();
      const transport = readProjectTransport(project);
      return {
        contextLayerVisible: project.contextLayerVisible === true,
        newProjectShowPlans: prefs.newProjectShowPlans === true,
        alwaysShowFlowPorts: prefs.alwaysShowFlowPorts === true,
        showAssemblyIndex: prefs.showAssemblyIndex === true,
        pcbRouting: prefs.pcbRouting === true,
        recentProjects: prefs.recentProjects,
        frontierApiKey: prefs.frontierApiKey,
        transportKind: transport.kind,
        transportModel: transport.model,
        transportBaseUrl: transport.baseUrl,
        liveConfigured: isLiveTransportConfigured(transport)
      };
    },
    onChange(id, checked) {
      if (id === 'show-plans') {
        setContextLayerVisible(checked);
        renderAll();
        return;
      }
      if (id === 'new-project-show-plans') {
        writeAppSettings({
          ...readAppSettings(),
          newProjectShowPlans: checked
        });
        if (settingsPanel) settingsPanel.sync();
        return;
      }
      if (id === 'always-show-flow-ports') {
        writeAppSettings({
          ...readAppSettings(),
          alwaysShowFlowPorts: checked
        });
        if (settingsPanel) settingsPanel.sync();
        renderAll();
        return;
      }
      if (id === 'show-assembly-index') {
        writeAppSettings({
          ...readAppSettings(),
          showAssemblyIndex: checked
        });
        if (settingsPanel) settingsPanel.sync();
        renderAll();
        return;
      }
      if (id === 'pcb-routing') {
        writeAppSettings({
          ...readAppSettings(),
          pcbRouting: checked
        });
        if (settingsPanel) settingsPanel.sync();
        renderAll();
      }
    },
    onSecretChange(id, value) {
      if (id !== 'frontier-api-key') return;
      writeAppSettings({
        ...readAppSettings(),
        frontierApiKey: value
      });
    },
    onTransportChange(id, value) {
      if (id === 'transport-kind') setProjectTransport({ kind: value });
      else if (id === 'transport-base-url') setProjectTransport({ baseUrl: value });
      else if (id === 'transport-model') setProjectTransport({ model: value });
      if (settingsPanel) settingsPanel.sync();
      syncSidePanel();
    },
    async onTestTransport() {
      const result = await testTransportConnection(readProjectTransport(getState()), {
        apiKey: readAppSettings().frontierApiKey
      });
      showToast(messageForTestTransport(result.ok));
    },
    onAction(id) {
      if (id === 'show-shortcuts') {
        if (settingsPanel) settingsPanel.close();
        shortcutsPanel.open();
        return;
      }
      if (settingsPanel) settingsPanel.close();
      if (id === 'new-project') {
        handleNewProject();
        return;
      }
      if (id === 'open-project') {
        handleLoadProject();
        return;
      }
      if (id === 'save-project') {
        handleSaveProject();
        return;
      }
      if (id === 'save-project-as') {
        handleSaveProjectAs();
      }
    },
    onOpenRecent(entry) {
      if (settingsPanel) settingsPanel.close();
      handleOpenRecent(entry);
    }
  });
  document.body.appendChild(settingsPanel.el);

  /** Shared with keyboard chords (Ctrl/Cmd+S / +O). */
  let setFileNameChrome = (name) => {};

  async function rememberProjectFile(fileName) {
    if (!fileName) return;
    writeAppSettings(
      rememberRecentProject(readAppSettings(), {
        name: getState().name,
        path: fileName
      })
    );
    await persistBoundFileAsRecent();
    if (settingsPanel) settingsPanel.sync();
  }

  function handleNewProject() {
    if (shouldConfirmNewProject(getState())) {
      const ok = confirm('Create a new empty project? This clears the autosaved session.');
      if (!ok) return;
    }
    newProject();
    clearFileBinding();
    setViewport({ x: 0, y: 0, zoom: 1 });
    syncSidePanel();
    setFileNameChrome('untitled');
    renderAll();
  }

  async function handleLoadProject() {
    try {
      const project = await loadProjectFromDisk();
      loadIntoState(project, { fileName: getBoundFileName() || null });
      setViewport(project.viewport);
      syncSidePanel();
      setFileNameChrome(project.name);
      await rememberProjectFile(getBoundFileName() || project.name);
      renderAll();
    } catch (err) {
      if (err && err.message === 'No file selected') return;
      if (err && (err.name === 'AbortError' || err.message?.includes('aborted'))) return;
      alert('Could not load project: ' + (err.message || err));
    }
  }

  async function handleOpenRecent(entry) {
    try {
      const project = await loadRecentProject(entry && entry.path);
      loadIntoState(project, { fileName: getBoundFileName() || entry.path });
      setViewport(project.viewport);
      syncSidePanel();
      setFileNameChrome(project.name);
      await rememberProjectFile(getBoundFileName() || entry.path);
      renderAll();
    } catch (err) {
      if (err && err.code === 'recent-unavailable') {
        alert('Could not reopen that file. Use Open to pick it again.');
        return;
      }
      alert('Could not load project: ' + (err.message || err));
    }
  }

  async function finishDiskSave(result) {
    markDiskSaved(result.fileName);
    flushAutosave();
    await rememberProjectFile(result.fileName);
    refreshTopChrome();
  }

  async function handleSaveProject() {
    const project = getState();
    const vp = getViewport();
    project.viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
    try {
      const result = await saveProjectToDisk(project);
      await finishDiskSave(result);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      markDiskSaveFailed();
      refreshTopChrome();
      alert('Could not save project: ' + (err.message || err));
    }
  }

  async function handleSaveProjectAs() {
    const project = getState();
    const vp = getViewport();
    project.viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
    try {
      const result = await saveProjectAsToDisk(project);
      await finishDiskSave(result);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      markDiskSaveFailed();
      refreshTopChrome();
      alert('Could not save project: ' + (err.message || err));
    }
  }

  /** Export Active Head assembly as a real file (not project graph JSON). */
  async function handleExportDocument() {
    try {
      const result = await exportActiveDocument(getState());
      if (!result.ok) {
        showToast(messageForExportDocument(false, { reason: result.reason }));
        return;
      }
      showToast(
        messageForExportDocument(true, { fileName: result.fileName })
      );
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      showToast(messageForExportDocument(false));
      console.warn('export document failed', err);
    }
  }

  /** Copy Active Head assembly as plain text to the clipboard. */
  async function handleCopyDocument() {
    try {
      const result = await copyActiveDocument(getState());
      if (!result.ok) {
        showToast(messageForCopyDocument(false, { reason: result.reason }));
        return;
      }
      showToast(messageForCopyDocument(true));
    } catch (err) {
      showToast(messageForCopyDocument(false, { reason: 'copy-failed' }));
      console.warn('copy document failed', err);
    }
  }

  async function handleCopyPackage(nodeId = getSelected()) {
    try {
      const result = await copyPackage(getState(), nodeId);
      if (!result.ok) {
        showToast(messageForPackage(false, { reason: result.reason, empty: !nodeId }));
        return;
      }
      rememberLastPackage(nodeId);
      showToast(
        messageForPackage(true, {
          action: 'copy',
          ambiguous: result.ambiguousOwner
        })
      );
      refreshPackagePreview();
    } catch (err) {
      showToast(messageForPackage(false, { reason: 'copy-failed' }));
      console.warn('copy package failed', err);
    }
  }

  async function handlePasteReply() {
    const nodeId = getSelected();
    if (!nodeId) {
      showToast(messageForPasteReply(false, { reason: 'no-selection' }));
      return;
    }
    let text = '';
    try {
      if (
        typeof navigator === 'undefined' ||
        !navigator.clipboard ||
        typeof navigator.clipboard.readText !== 'function'
      ) {
        showToast(messageForPasteReply(false, { reason: 'copy-unavailable' }));
        return;
      }
      text = await navigator.clipboard.readText();
    } catch (err) {
      showToast(messageForPasteReply(false, { reason: 'copy-failed' }));
      console.warn('paste reply clipboard failed', err);
      return;
    }
    const result = pastePackageReply(nodeId, text);
    showToast(messageForPasteReply(result.ok, { reason: result.reason }));
    renderAll();
  }

  async function handleSendPackage(opts = {}) {
    const nodeId = getSelected();
    if (!nodeId) {
      showToast(messageForSendPackage(false, { reason: 'no-selection' }));
      return;
    }
    try {
      const result = await sendSelectedPackage(nodeId, {
        apiKey: readAppSettings().frontierApiKey,
        steeringNote: opts.steeringNote
      });
      const received = result.received;
      const reason = (received && received.reason) || result.reason;
      const ok = !!(result.ok && (!received || received.ok));
      showToast(messageForSendPackage(ok, { reason }));
      renderAll();
    } catch (err) {
      showToast(messageForSendPackage(false));
      console.warn('send package failed', err);
    }
  }

  function handleAcceptReply(draft = {}) {
    const nodeId = getSelected();
    if (!nodeId) {
      showToast(messageForAcceptReply(false, { reason: 'no-selection' }));
      return;
    }
    const result = acceptPackageReply(nodeId, draft);
    showToast(messageForAcceptReply(result.ok, { reason: result.reason }));
    renderAll();
  }

  function handleRejectReply() {
    const nodeId = getSelected();
    if (!nodeId) {
      showToast(messageForRejectReply(false, { reason: 'no-selection' }));
      return;
    }
    const result = rejectSelectedReply(nodeId);
    showToast(messageForRejectReply(result.ok, { reason: result.reason }));
    renderAll();
  }

  async function handleResendPackage(opts = {}) {
    const nodeId = getSelected();
    if (!nodeId) {
      showToast(messageForResendPackage(false, { reason: 'no-selection' }));
      return;
    }
    try {
      const result = await resendSelectedPackage(nodeId, {
        apiKey: readAppSettings().frontierApiKey,
        steeringNote: opts.steeringNote
      });
      const received = result.received;
      const reason = (received && received.reason) || result.reason;
      const ok = !!(result.ok && (!received || received.ok));
      showToast(messageForResendPackage(ok, { reason }));
      renderAll();
    } catch (err) {
      showToast(messageForResendPackage(false));
      console.warn('resend package failed', err);
    }
  }

  const ui = initUI({
    shell: appShell,
    onToggleCodeView() {
      toggleCodeView();
      syncSidePanel();
    },
    onTogglePackageView() {
      togglePackageView();
      syncSidePanel();
    },
    onShowShortcuts() {
      if (settingsPanel) settingsPanel.close();
      shortcutsPanel.toggle();
    },
    onShowSettings() {
      shortcutsPanel.close();
      if (settingsPanel) settingsPanel.toggle();
    },
    onNewProject: handleNewProject,
    onLoadProject: handleLoadProject,
    onSaveProject: handleSaveProject,
    onUndo() {
      if (undo()) renderAll();
      else refreshHistoryChrome();
    },
    onRedo() {
      if (redo()) renderAll();
      else refreshHistoryChrome();
    },
    onSaveName(name) {
      saveName(name);
      ui.setFileName(name);
      refreshTopChrome();
    },
    onNewNodeAtCenter() {
      const center = canvasCenter();
      addNode(snapToGrid(center.x - 160), snapToGrid(center.y - 80));
      renderAll();
    },
    onNewPlanAtCenter() {
      const center = canvasCenter();
      addPlan(snapToGrid(center.x - 160), snapToGrid(center.y - 80));
      showToast('New Plan created');
      renderAll();
    },
    onTogglePlans() {
      toggleContextLayerVisible();
      renderAll();
    },
    onFrameView() {
      const size = getCanvasSize();
      const result = computeFrame({
        project: getState(),
        selectedIds: getSelectedIds(),
        viewWidth: size.width,
        viewHeight: size.height
      });
      if (!result.ok) {
        showToast(messageForFrame(false, { empty: true }));
        return;
      }
      setViewport(result.viewport, { notify: true });
    },
    onSetActiveHead(nodeId) {
      if (!nodeId) return;
      const project = getState();
      const node = project.nodes.find(n => n.id === nodeId);
      if (!node || !node.isHead) {
        showToast(messageForSetActiveHead(false, { notHead: true }));
        return;
      }
      if (project.activeHeadId === nodeId) {
        showToast(messageForSetActiveHead(false, { alreadyActive: true }));
        return;
      }
      if (doSetActiveHead(nodeId)) {
        showToast(messageForSetActiveHead(true));
        renderAll();
      } else {
        showToast(messageForSetActiveHead(false));
      }
    },
    onCreateHeadAt(x, y) {
      doCreateHead(x, y, '', true);
      showToast('New Head created');
      renderAll();
    },
    onCreateNodeAt(x, y) {
      addNode(x, y);
      renderAll();
    },
    onCreatePlanAt(x, y) {
      addPlan(x, y);
      showToast('New Plan created');
      renderAll();
    },
    onDuplicate(nodeId) {
      // Prefer selection captured when the context menu opened
      const ids = appShell.contextSelectedIds || getSelectedIds();
      let copies = null;
      if (ids && ids.length > 0) {
        copies = doDuplicateSelected(ids);
      } else if (nodeId) {
        copies = doDuplicateNode(nodeId);
      }
      toastDuplicateResult(copies);
      renderAll();
    },
    onDelete(nodeId) {
      // Prefer selection captured when the context menu opened
      const ids = appShell.contextSelectedIds || getSelectedIds();
      let result = { ok: false, count: 0, detachedPlans: 0 };
      if (ids && ids.length > 0) {
        result = doDeleteSelected(ids);
      } else if (nodeId) {
        result = doDeleteNode(nodeId);
      }
      toastDeleteResult(result);
      if (result.ok) renderAll();
    },
    onCodeSpacing(mode, headId = null) {
      setCodeSpacing(mode, headId);
      renderAll();
    },
    onIndentSize(size, headId = null) {
      setIndentSize(size, headId);
      renderAll();
    },
    // Gear residual settings (value, headId) — mirrors set* APIs
    onPlainIndentHelp(enabled, headId = null) {
      if (setPlainIndentHelp(enabled === true, headId) != null) renderAll();
    },
    onJsonLayout(layout, headId = null) {
      if (setJsonLayout(layout, headId) != null) renderAll();
    },
    onConnectSelection() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      if (ids.length < 2) {
        showToast(messageForConnect(false, { empty: true }));
        return;
      }
      // Two-node quick-connect: first selected → second selected
      const a = ids[0];
      const b = ids[1];
      const result = tryConnect(a, b);
      if (result.ok) {
        showToast(messageForConnect(true));
        renderAll();
      } else {
        showToast(messageForConnect(false, { reason: result.reason }));
      }
    },
    onConnectSelectionOrder() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      if (ids.length < 2) {
        showToast('Select at least two nodes to connect in order');
        return;
      }
      const result = tryConnectChain(ids);
      reportChainResult(result);
      if (result.created > 0) renderAll();
    },
    onConnectSpatial() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      if (ids.length < 2) {
        showToast('Select at least two nodes to connect by layout');
        return;
      }
      const ordered = sortIdsSpatially(ids);
      const result = tryConnectChain(ordered);
      reportChainResult(result);
      if (result.created > 0) renderAll();
    },
    onAttachSelection() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      if (ids.length < 2) {
        showToast(messageForAttach(false, { empty: true }));
        return;
      }
      const result = tryAttachSelection(ids);
      if (result.ok) {
        showToast(messageForAttach(true, { created: result.created }));
        renderAll();
      } else {
        showToast(messageForAttach(false, { reason: result.reason }));
      }
    },
    onLinkSelection() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      if (ids.length < 2) {
        showToast(messageForLink(false, { empty: true }));
        return;
      }
      const result = tryLinkSelection(ids);
      if (result.ok) {
        showToast(messageForLink(true, { created: result.created }));
        renderAll();
      } else {
        showToast(messageForLink(false, { reason: result.reason }));
      }
    },
    async onCopyPackage() {
      await handleCopyPackage(
        appShell.contextNodeId || getSelected()
      );
    },
    async onDownloadPackage() {
      const nodeId =
        appShell.contextNodeId || getSelectedIds()[getSelectedIds().length - 1];
      try {
        const result = await downloadPackage(getState(), nodeId);
        if (!result.ok) {
          showToast(messageForPackage(false, { reason: result.reason, empty: !nodeId }));
          return;
        }
        showToast(
          messageForPackage(true, {
            action: 'download',
            fileName: result.fileName,
            ambiguous: result.ambiguousOwner
          })
        );
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        showToast(messageForPackage(false));
        console.warn('download package failed', err);
      }
    },
    onDisconnectSelection() {
      // Use the selection captured when the menu opened (not live state)
      const ids = appShell.contextSelectedIds || getSelectedIds();
      const result = doDisconnectSelection(ids);
      showToast(messageForDisconnect(result.ok, result));
      if (result.ok) renderAll();
    },
    onSetAsContainer(nodeId, asContainer) {
      if (!nodeId) {
        showToast('Select a node to mark as container');
        return;
      }
      if (doSetAsContainer(nodeId, asContainer !== false)) {
        showToast(asContainer !== false ? 'Marked as container' : 'Container flag removed');
        renderAll();
      } else {
        showToast('Could not change container flag');
      }
    },
    onToggleApplyIndentation(nodeId) {
      if (!nodeId) return;
      if (doToggleApplyIndentation(nodeId)) {
        const node = getState().nodes.find(n => n.id === nodeId);
        showToast(
          node && node.applyIndentation !== false
            ? 'Apply indentation: on'
            : 'Apply indentation: off'
        );
        renderAll();
      }
    },
    onGroupSelection() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      const result = doGroupSelection(ids);
      if (result.ok && result.node && result.node.isHead) {
        showToast(messageForSelectionToFile(true, { promoted: true }));
      } else {
        showToast(
          messageForGroup(result.ok, {
            empty: result.reason === 'empty',
            multiHead: result.reason === 'multi-head',
            nestedPlanContainer: result.reason === 'nested-plan-container',
            promoted: !!result.promoted
          })
        );
      }
      if (result.ok) renderAll();
    },
    onSelectionToFile() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      const result = doSelectionToFile(ids);
      // Minted File only — promoting an existing Head does not invent a tab
      if (result.ok && result.node && !result.promoted) openTab(result.node.id);
      showToast(
        messageForSelectionToFile(result.ok, {
          empty: result.reason === 'empty',
          multiHead: result.reason === 'multi-head',
          promoted: !!result.promoted
        })
      );
      if (result.ok) renderAll();
    },
    onRemoveFromContainer() {
      const ids = appShell.contextSelectedIds || getSelectedIds();
      if (!ids || ids.length === 0) {
        showToast('Select nodes inside a container');
        return;
      }
      const n = doRemoveFromContainer(ids);
      if (n > 0) {
        showToast(n === 1 ? 'Removed from container' : `Removed ${n} from container`);
        renderAll();
      } else {
        showToast('Not inside a container');
      }
    },
    onResetNodeSize(nodeId) {
      const id = nodeId || appShell.contextNodeId;
      if (!id) {
        showToast('Select a node to reset size');
        return;
      }
      if (doResetNodeSize(id)) {
        showToast('Size reset');
        renderAll();
      } else {
        showToast('Could not reset size');
      }
    },
    onToggleJsonIsArray(nodeId) {
      const id = nodeId || appShell.contextNodeId;
      if (!id) return;
      const next = toggleJsonIsArray(id);
      if (next == null) return;
      showToast(next ? 'JSON array []' : 'JSON object {}');
      renderAll();
    },
    onToggleYamlIsSequence(nodeId) {
      const id = nodeId || appShell.contextNodeId;
      if (!id) return;
      const next = toggleYamlIsSequence(id);
      if (next == null) return;
      showToast(next ? 'YAML sequence' : 'YAML mapping');
      renderAll();
    }
  });

  // Wire shell ports after UI menus are bound (composition root only)
  appShell.onRender = renderAll;
  appShell.onCreateNode = (x, y) => {
    addNode(x, y);
    renderAll();
  };
  appShell.onToggleCodeView = () => {
    syncSidePanel();
  };
  appShell.onEdgeClick = (edgeId) => {
    doDeleteEdge(edgeId);
    renderAll();
  };

  initPointerInteractions(canvasContainer, wrapperEl, {
    shell: appShell,
    onRender: renderAll,
    onRenderEdges: () => renderEdges(getState()),
    onSelectionChange: refreshPackagePreview
  });

  initKeyboard({
    shell: appShell,
    onRender: renderAll,
    onToggleCodeView: () => {
      syncSidePanel();
    },
    onTogglePackageView: () => {
      syncSidePanel();
    },
    onSaveProject: handleSaveProject,
    onLoadProject: handleLoadProject,
    onShowShortcuts: () => {
      if (settingsPanel) settingsPanel.close();
      shortcutsPanel.toggle();
    },
    onCloseShortcuts: () => shortcutsPanel.close(),
    isShortcutsOpen: () => shortcutsPanel.isOpen(),
    onCloseSettings: () => settingsPanel && settingsPanel.close(),
    isSettingsOpen: () => !!(settingsPanel && settingsPanel.isOpen())
  });

  // Persist before leaving the page
  window.addEventListener('beforeunload', (e) => {
    const project = getState();
    const vp = getViewport();
    project.viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
    flushAutosave();
    if (shouldPromptUnload(getDiskStatus())) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  saveChrome = ui;
  setFileNameChrome = (name) => ui.setFileName(name);

  const project = getState();
  setViewport(project.viewport);
  syncSidePanel(project);
  ui.setFileName(project.name);
  // Disk chrome: autosave restore / fresh session is "Not saved to a file" until Save.
  renderAll();
}

init().catch((err) => {
  console.error('NodePad failed to start', err);
  document.body.innerHTML =
    '<pre style="color:#F7768E;padding:24px;font-family:monospace">Failed to start NodePad:\n' +
    (err && err.message ? err.message : String(err)) +
    '</pre>';
});
