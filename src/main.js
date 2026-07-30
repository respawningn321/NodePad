/**
 * NodeCode — Main Entry Point
 * Visual Node-Based Code Organizer v0
 * Pure HTML/CSS/JS — Zero Dependencies
 */

import {
  saveProject,
  loadProjectFromFile,
  snapToGrid
} from './model/project.js';
import { isEligibleAsHead } from './model/edge.js';
import {
  getState,
  getSelected,
  getEditing,
  getEditingField,
  selectNode,
  addNode,
  doToggleCollapse,
  finishExpandLayout,
  doDeleteNode,
  doDuplicateNode,
  doSetHead,
  doDeleteEdge,
  toggleCodeView,
  toggleShowTitles,
  updateNodeField,
  saveName,
  newProject,
  loadIntoState,
  setCodeViewOpen,
  setCodeSpacing,
  tryRestoreAutosave,
  flushAutosave,
  startEditing,
  stopEditing,
  markDirty
} from './state.js';
import { initCanvas, clientToCanvas, setViewport, getViewport } from './view/canvas.js';
import { initNodeView, renderAllNodes } from './view/nodeView.js';
import { initConnectionLayer, renderEdges } from './view/connectionLayer.js';
import { initCodeView, showCodeView, updateCodeView } from './view/codeView.js';
import { initUI } from './view/ui.js';
import { initPointerInteractions } from './interaction/pointer.js';
import { initKeyboard } from './interaction/keyboard.js';

// ── Render ─────────────────────────────────────────────
function renderAll() {
  const project = getState();
  const vp = getViewport();
  project.viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };

  renderAllNodes(project, getSelected(), getEditing(), getEditingField());
  renderEdges(project);
  updateCodeView(project);
  window._selectedNode = getSelected();
}

function renderLight() {
  const project = getState();
  renderEdges(project);
  updateCodeView(project);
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
function init() {
  // Restore autosaved work before building UI (never block boot on bad save)
  try {
    tryRestoreAutosave();
  } catch (err) {
    console.warn('Autosave restore failed, starting empty:', err);
  }

  const shell = document.createElement('div');
  shell.id = 'app-shell';
  shell.style.cssText =
    'display: flex; flex-direction: column; height: 100vh; width: 100vw; overflow: hidden;';

  const main = document.createElement('div');
  main.id = 'main-area';
  main.style.cssText = `
    display: flex;
    flex: 1;
    margin-left: 48px;
    margin-top: 40px;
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
    cursor: grab;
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

  main.appendChild(canvasContainer);
  shell.appendChild(main);
  document.body.appendChild(shell);

  let viewportSaveTimer = null;
  initCanvas(canvasContainer, wrapperEl, gridEl, (vp) => {
    getState().viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
    // Debounce viewport autosave while panning/zooming
    if (viewportSaveTimer) clearTimeout(viewportSaveTimer);
    viewportSaveTimer = setTimeout(() => markDirty(), 400);
  });

  initConnectionLayer(wrapperEl, (edgeId) => {
    doDeleteEdge(edgeId);
    renderAll();
  });

  initNodeView(wrapperEl, {
    onToggleCollapse: handleToggleCollapse,
    onTitleChange(nodeId, value) {
      updateNodeField(nodeId, 'title', value);
      updateCodeView(getState());
    },
    onContentChange(nodeId, value) {
      updateNodeField(nodeId, 'content', value);
      const nodeEl = wrapperEl.querySelector(`[data-node-id="${nodeId}"] > .node`);
      const node = getState().nodes.find(n => n.id === nodeId);
      if (node && nodeEl && !node.collapsed) {
        node.height = nodeEl.offsetHeight;
      }
      renderLight();
    },
    onNodeMouseDown(nodeId) {
      selectNode(nodeId);
      window._selectedNode = nodeId;
    },
    onNodeContext(nodeId, e) {
      selectNode(nodeId);
      window._selectedNode = nodeId;
      if (window._showContextMenu) {
        const project = getState();
        window._showContextMenu(e.clientX, e.clientY, nodeId, {
          canSetHead: isEligibleAsHead(project, nodeId),
          isHead: project.headId === nodeId,
          codeSpacing: project.codeSpacing || 'double'
        });
      }
      renderAll();
    },
    onStartEdit(nodeId, field = 'body') {
      startEditing(nodeId, field);
      renderAll();
    },
    onStopEdit() {
      stopEditing();
      renderAll();
    },
    onHeadSettings(nodeId, e) {
      selectNode(nodeId);
      const project = getState();
      if (window._showHeadSettings) {
        window._showHeadSettings(
          e.clientX,
          e.clientY,
          project.codeSpacing || 'double'
        );
      }
    }
  });

  const codePanel = initCodeView({
    onToggleTitles() {
      toggleShowTitles();
      updateCodeView(getState());
    }
  });
  main.appendChild(codePanel);

  const ui = initUI({
    onToggleCodeView() {
      const open = toggleCodeView();
      showCodeView(open);
      updateCodeView(getState());
    },
    onNewProject() {
      if (getState().nodes.length > 0) {
        const ok = confirm('Create a new empty project? This clears the autosaved session.');
        if (!ok) return;
      }
      newProject();
      setViewport({ x: 0, y: 0, zoom: 1 });
      showCodeView(false);
      ui.setFileName('untitled');
      renderAll();
    },
    async onLoadProject() {
      try {
        const project = await loadProjectFromFile();
        loadIntoState(project);
        setViewport(project.viewport);
        showCodeView(!!project.codeViewOpen);
        setCodeViewOpen(!!project.codeViewOpen);
        ui.setFileName(project.name);
        renderAll();
      } catch (err) {
        if (err && err.message === 'No file selected') return;
        if (err && (err.name === 'AbortError' || err.message?.includes('aborted'))) return;
        alert('Could not load project: ' + (err.message || err));
      }
    },
    onSaveProject() {
      const project = getState();
      const vp = getViewport();
      project.viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
      saveProject(project);
      flushAutosave();
    },
    onSaveName(name) {
      saveName(name);
      ui.setFileName(name);
    },
    onNewNodeAtCenter() {
      const rect = canvasContainer.getBoundingClientRect();
      const center = clientToCanvas(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2
      );
      addNode(snapToGrid(center.x - 160), snapToGrid(center.y - 80));
      renderAll();
    },
    onSetHead(nodeId) {
      if (!nodeId) return;
      if (!isEligibleAsHead(getState(), nodeId)) {
        alert('Only nodes with no incoming connections can be set as HEAD.');
        return;
      }
      doSetHead(nodeId);
      renderAll();
    },
    onDuplicate(nodeId) {
      if (nodeId) {
        selectNode(nodeId);
        doDuplicateNode(nodeId);
      }
      renderAll();
    },
    onDelete(nodeId) {
      if (nodeId) doDeleteNode(nodeId);
      renderAll();
    },
    onCreateNodeAt(x, y) {
      addNode(x, y);
      renderAll();
    },
    onCodeSpacing(mode) {
      setCodeSpacing(mode);
      updateCodeView(getState());
    }
  });

  window._onRender = renderAll;
  window._onCreateNode = (x, y) => {
    addNode(x, y);
    renderAll();
  };
  window._onToggleCodeView = () => {
    showCodeView(getState().codeViewOpen);
    updateCodeView(getState());
  };
  window._selectedNode = null;
  window._getState = getState;

  initPointerInteractions(canvasContainer, wrapperEl, {
    onRender: renderAll,
    onRenderEdges: () => renderEdges(getState())
  });

  initKeyboard({
    onRender: renderAll,
    onToggleCodeView: () => {
      showCodeView(getState().codeViewOpen);
      updateCodeView(getState());
    }
  });

  // Persist before leaving the page
  window.addEventListener('beforeunload', () => {
    const project = getState();
    const vp = getViewport();
    project.viewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
    flushAutosave();
  });

  const project = getState();
  setViewport(project.viewport);
  showCodeView(project.codeViewOpen);
  ui.setFileName(project.name);
  renderAll();
}

init();
