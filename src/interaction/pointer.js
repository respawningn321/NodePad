/**
 * Pointer interactions — drag, select, connect, create
 * Single-click selects; double-click edits; empty canvas left-drag pans (canvas.js)
 */

import {
  getState,
  getSelected,
  selectNode,
  deselectAll,
  doMoveNode,
  commitMoveNode,
  beginGesture,
  tryConnect,
  startEditing,
  stopEditing,
  getEditing
} from '../state.js';
import { isEligibleAsHead } from '../model/edge.js';
import { getBottomHandle, getTopHandle } from '../utils.js';
import { updateNodePosition, updateSelectionStyles } from '../view/nodeView.js';
import { createTempLine, removeTempLine, renderEdges } from '../view/connectionLayer.js';
import { clientToCanvas, isCanvasPanning } from '../view/canvas.js';
import { snapToGrid } from '../model/project.js';

let isDragging = false;
let isConnecting = false;
let currentDragId = null;
let currentConnectId = null;
let connectHandleType = null;
let dragOffset = { x: 0, y: 0 };
let dragMoved = false;
let gestureStarted = false;

let onRender = null;
let onRenderEdges = null;

function isOnNodeChrome(target) {
  return !!target?.closest?.(
    '[data-node-id], .handle, .edge, .node, .context-menu, .node-settings-menu'
  );
}

/** Clear selection/edit when clicking empty canvas (works even if pan starts first) */
function clearSelectionOnEmpty(e) {
  if (e.button !== 0) return false;
  if (isOnNodeChrome(e.target)) return false;
  if (e.target.closest?.('.code-view-panel, .top-bar, .sidebar')) return false;

  const wasEditing = !!getEditing();
  const wasSelected = !!getSelected();
  deselectAll();
  window._selectedNode = null;
  if (window._hideContextMenus) window._hideContextMenus();

  if (wasEditing) onRender();
  else if (wasSelected) updateSelectionStyles(null);
  return true;
}

export function initPointerInteractions(canvasEl, wrapperEl, callbacks = {}) {
  onRender = callbacks.onRender || (() => window._onRender && window._onRender());
  onRenderEdges = callbacks.onRenderEdges || (() => renderEdges(getState()));

  // Capture phase so we deselect even when canvas pan starts first
  canvasEl.addEventListener('mousedown', onMouseDownCapture, true);
  canvasEl.addEventListener('mousedown', onMouseDown);
  canvasEl.addEventListener('dblclick', onDblClick);
  canvasEl.addEventListener('contextmenu', onContextClick);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
}

function onMouseDownCapture(e) {
  // Always deselect on empty-canvas click (before pan steals the event flow)
  clearSelectionOnEmpty(e);
}

function onMouseDown(e) {
  if (e.button === 1) return;
  // Empty canvas is handled in capture (deselect + pan). Don't treat as node op.
  if (!isOnNodeChrome(e.target) && e.button === 0) return;
  if (isCanvasPanning()) return;

  const handle = e.target.closest('.handle');
  if (handle && e.button === 0) {
    e.stopPropagation();
    e.preventDefault();
    stopEditing();
    startConnection(handle);
    return;
  }

  // Collapse / settings — leave to their own handlers
  if (e.target.closest('.collapse-btn, .node-settings-btn')) {
    return;
  }

  const nodeWrapper = e.target.closest('[data-node-id]');
  if (nodeWrapper && e.button === 0) {
    const nodeId = nodeWrapper.dataset.nodeId;
    const isEditingThis = getEditing() === nodeId;

    // While editing this node, clicks inside editable fields stay in the field
    if (
      isEditingThis &&
      e.target.closest('.node-body.editable, .node-title.editable, .head-title-edit.editable')
    ) {
      return;
    }

    // Any other click on a node ends edit mode and selects/drags
    const leftEdit = !!getEditing();
    if (leftEdit) stopEditing();

    e.stopPropagation();
    selectNode(nodeId);
    window._selectedNode = nodeId;

    // Start drag from anywhere on the node (select-friendly)
    isDragging = true;
    currentDragId = nodeId;
    dragMoved = false;
    gestureStarted = false;

    const project = getState();
    const node = project.nodes.find(n => n.id === nodeId);
    if (node) {
      const canvasPos = clientToCanvas(e.clientX, e.clientY);
      dragOffset = {
        x: canvasPos.x - node.position.x,
        y: canvasPos.y - node.position.y
      };
    }

    if (leftEdit) onRender();
    else updateSelectionStyles(nodeId);
    return;
  }
}

function onMouseMove(e) {
  if (isDragging && currentDragId) {
    if (!gestureStarted) {
      beginGesture();
      gestureStarted = true;
    }
    dragMoved = true;
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    const x = canvasPos.x - dragOffset.x;
    const y = canvasPos.y - dragOffset.y;
    doMoveNode(currentDragId, x, y);
    updateNodePosition(currentDragId, x, y);
    onRenderEdges();
    return;
  }

  if (isConnecting && currentConnectId) {
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    const sourceNode = getState().nodes.find(n => n.id === currentConnectId);
    if (sourceNode) {
      const project = getState();
      const handle =
        connectHandleType === 'top'
          ? getTopHandle(sourceNode)
          : getBottomHandle(sourceNode, project.headId === sourceNode.id);
      createTempLine(handle.x, handle.y, canvasPos.x, canvasPos.y);
    }
  }
}

function onMouseUp(e) {
  if (isDragging) {
    if (currentDragId && dragMoved) {
      const node = getState().nodes.find(n => n.id === currentDragId);
      if (node) {
        commitMoveNode(currentDragId, node.position.x, node.position.y);
        updateNodePosition(
          currentDragId,
          snapToGrid(node.position.x),
          snapToGrid(node.position.y)
        );
      }
      onRender();
    }
    isDragging = false;
    currentDragId = null;
    dragMoved = false;
    gestureStarted = false;
    return;
  }

  if (isConnecting) {
    finishConnection(e);
    removeTempLine();
    isConnecting = false;
    currentConnectId = null;
    connectHandleType = null;
  }
}

function finishConnection(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const handle = el?.closest?.('.handle');
  if (!handle) return;

  const otherId = handle.dataset.nodeId;
  const otherType = handle.dataset.handleType;
  if (!otherId || otherId === currentConnectId) return;

  let sourceId = null;
  let targetId = null;

  if (connectHandleType === 'bottom' && otherType === 'top') {
    sourceId = currentConnectId;
    targetId = otherId;
  } else if (connectHandleType === 'top' && otherType === 'bottom') {
    sourceId = otherId;
    targetId = currentConnectId;
  } else {
    return;
  }

  if (tryConnect(sourceId, targetId)) {
    onRender();
  }
}

function startConnection(handleEl) {
  const nodeId = handleEl.dataset.nodeId;
  const handleType = handleEl.dataset.handleType;
  const project = getState();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return;
  if (project.headId === nodeId && handleType === 'top') return;

  isConnecting = true;
  currentConnectId = nodeId;
  connectHandleType = handleType;
}

function onDblClick(e) {
  // Double-click node content/title → edit
  const nodeWrapper = e.target.closest('[data-node-id]');
  if (nodeWrapper) {
    e.preventDefault();
    e.stopPropagation();
    const nodeId = nodeWrapper.dataset.nodeId;
    // Don't edit via collapse/handle
    if (e.target.closest('.handle, .collapse-btn, .node-settings-btn')) return;
    const field = e.target.closest('.node-title, .head-title-edit')
      ? 'title'
      : 'body';
    startEditing(nodeId, field);
    window._selectedNode = nodeId;
    onRender();
    return;
  }

  // Double-click empty canvas → new node
  // (single-click already deselects — avoid accidental creates when just clicking off)
  if (e.target.closest('.code-view-panel, .top-bar, .sidebar, .context-menu')) {
    return;
  }
  const canvasPos = clientToCanvas(e.clientX, e.clientY);
  if (window._onCreateNode) {
    window._onCreateNode(snapToGrid(canvasPos.x), snapToGrid(canvasPos.y));
  }
}

function onContextClick(e) {
  const nodeWrapper = e.target.closest('[data-node-id]');
  if (nodeWrapper) {
    e.preventDefault();
    const nodeId = nodeWrapper.dataset.nodeId;
    selectNode(nodeId);
    window._selectedNode = nodeId;
    updateSelectionStyles(nodeId);
    if (window._showContextMenu) {
      const project = getState();
      window._showContextMenu(e.clientX, e.clientY, nodeId, {
        canSetHead: isEligibleAsHead(project, nodeId),
        isHead: project.headId === nodeId,
        codeSpacing: project.codeSpacing || 'double'
      });
    }
    return;
  }

  if (!e.target.closest('.code-view-panel, .top-bar, .sidebar, .context-menu')) {
    e.preventDefault();
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    if (window._showCanvasContextMenu) {
      window._showCanvasContextMenu(
        e.clientX,
        e.clientY,
        snapToGrid(canvasPos.x),
        snapToGrid(canvasPos.y)
      );
    }
  }
}
