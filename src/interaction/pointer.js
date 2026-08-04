/**
 * Pointer interactions — drag, multi-select, marquee, connect, create
 * Single-click selects; Ctrl/Cmd+click toggles; double-click edits
 * Left-drag empty = pan; Shift+left-drag empty = marquee
 */

import {
  getState,
  getSelected,
  getSelectedIds,
  selectNode,
  setSelection,
  deselectAll,
  doMoveNodes,
  commitMoveNodes,
  beginGesture,
  tryConnect,
  doCreateAndConnectFromHandle,
  doInsertNodeOnEdge,
  doReparentManyOntoInGesture,
  doUnparentIfOutsideInGesture,
  doResizeNode,
  commitResizeNode,
  refitContainers,
  getExpandedDragIds,
  startEditing,
  stopEditing,
  getEditing,
  getHeadAssemblySettings,
  getDocumentType,
  getJsonIsArray,
  getYamlIsSequence
} from '../state.js';
import { isHeadNode } from '../model/node.js';
import {
  findNodeAtPoint,
  getDescendantIds,
  isHiddenByCollapse,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H
} from '../model/hierarchy.js';
import { getBottomHandle, getTopHandle } from '../utils.js';
import { updateNodePosition, updateSelectionStyles } from '../view/nodeView.js';
import {
  createTempLine,
  removeTempLine,
  renderEdges,
  findEdgeNearNode,
  setInsertTargetEdge,
  clearInsertTargetHighlight
} from '../view/connectionLayer.js';
import {
  clientToCanvas,
  isCanvasPanning,
  beginMarqueeSuppressPan
} from '../view/canvas.js';
import { snapToGrid } from '../model/project.js';
import { showToast } from '../view/toast.js';

let isDragging = false;
let isResizing = false;
let isConnecting = false;
let isMarquee = false;
let currentDragIds = [];
let dragOrigins = new Map(); // id → { x, y }
let currentConnectId = null;
let connectHandleType = null;
/**
 * Shift-create intent for connection drag (ticket 4.14).
 * Armed if Shift is down at handle grab, pressed during the drag, or held
 * at mouseup. Relying on mouseup.shiftKey alone fails often when Shift is
 * released a frame early (common) or when the browser drops the modifier bit.
 */
let connectCreateArmed = false;
/** Live Shift key tracking (keydown/keyup), more reliable than event.shiftKey alone. */
let shiftKeyHeld = false;
let dragAnchorId = null;
let dragOffset = { x: 0, y: 0 };
let dragMoved = false;
let gestureStarted = false;
let marqueeStart = null; // canvas coords
let marqueeEl = null;
/**
 * Shift-drag unparent: set when Shift is held at grab (mousedown) on a nested
 * node, or while moving. Flow: Shift → grab → drag outside → drop → unparent.
 */
let shiftUnparentIntent = false;
/** Resize gesture state */
let resizeNodeId = null;
let resizeStart = null; // { clientX, clientY, width, height }
/**
 * When multi-selected and user presses on one of the selected nodes, keep the
 * group for a possible group-drag. If mouseup happens without a real drag,
 * collapse selection to this single node (Figma-style click vs drag).
 */
let pendingSingleSelectId = null;
let dragStartClient = null;
const DRAG_THRESHOLD_PX = 4;

let onRender = null;
let onRenderEdges = null;
let canvasElRef = null;

function isOnNodeChrome(target) {
  return !!target?.closest?.(
    '[data-node-id], .handle, .edge, .edge-hit, .edge-disconnect, .node, .context-menu, .node-settings-menu, .node-resize-handle'
  );
}

/** Start resizing a node from the corner grip (called from nodeView). */
export function startNodeResize(nodeId, e) {
  const project = getState();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || node.collapsed) return;
  isResizing = true;
  resizeNodeId = nodeId;
  resizeStart = {
    clientX: e.clientX,
    clientY: e.clientY,
    width: node.width || 320,
    height: node.height || 160
  };
  beginGesture();
  selectNode(nodeId);
  window._selectedNode = nodeId;
  updateSelectionStyles([nodeId]);
}

/** Clear selection/edit when clicking empty canvas (works even if pan starts first) */
function clearSelectionOnEmpty(e) {
  if (e.button !== 0) return false;
  if (isOnNodeChrome(e.target)) return false;
  if (e.target.closest?.('.code-view-panel, .top-bar, .sidebar')) return false;
  // Shift-marquee / Ctrl empty: don't wipe selection
  if (e.ctrlKey || e.metaKey || e.shiftKey) return false;

  const wasEditing = !!getEditing();
  const wasSelected = getSelectedIds().length > 0;
  deselectAll();
  window._selectedNode = null;
  if (window._hideContextMenus) window._hideContextMenus();

  if (wasEditing) onRender();
  else if (wasSelected) updateSelectionStyles([]);
  return true;
}

export function initPointerInteractions(canvasEl, wrapperEl, callbacks = {}) {
  canvasElRef = canvasEl;
  onRender = callbacks.onRender || (() => window._onRender && window._onRender());
  onRenderEdges = callbacks.onRenderEdges || (() => renderEdges(getState()));

  // Capture phase so we deselect even when canvas pan starts first
  canvasEl.addEventListener('mousedown', onMouseDownCapture, true);
  canvasEl.addEventListener('mousedown', onMouseDown);
  canvasEl.addEventListener('dblclick', onDblClick);
  canvasEl.addEventListener('contextmenu', onContextClick);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
  // Track Shift independently of mouseup.shiftKey (4.14 create-on-empty)
  document.addEventListener('keydown', onModifierKeyDown);
  document.addEventListener('keyup', onModifierKeyUp);
  window.addEventListener('blur', onWindowBlur);
}

function onModifierKeyDown(e) {
  if (e.key !== 'Shift') return;
  shiftKeyHeld = true;
  if (isConnecting) connectCreateArmed = true;
}

function onModifierKeyUp(e) {
  if (e.key !== 'Shift') return;
  shiftKeyHeld = false;
  // Keep connectCreateArmed until mouseup so early Shift release still creates
}

function onWindowBlur() {
  shiftKeyHeld = false;
}

/** True if Shift-create should run for the current connection finish. */
function wantsConnectCreate(e) {
  return !!(
    connectCreateArmed ||
    shiftKeyHeld ||
    (e && (e.shiftKey || e.getModifierState?.('Shift')))
  );
}

function onMouseDownCapture(e) {
  // Shift + left-drag on empty canvas = marquee selection
  if (
    e.button === 0 &&
    e.shiftKey &&
    !isOnNodeChrome(e.target) &&
    !e.target.closest?.('.code-view-panel, .top-bar, .sidebar')
  ) {
    beginMarqueeSuppressPan();
    startMarquee(e);
    // Fresh marquee replaces selection unless Ctrl also held
    if (!(e.ctrlKey || e.metaKey)) {
      const wasEditing = !!getEditing();
      const wasSelected = getSelectedIds().length > 0;
      deselectAll();
      window._selectedNode = null;
      if (window._hideContextMenus) window._hideContextMenus();
      if (wasEditing) onRender();
      else if (wasSelected) updateSelectionStyles([]);
    }
    e.preventDefault();
    return;
  }

  // Plain left-click empty: deselect (pan handled by canvas.js)
  clearSelectionOnEmpty(e);
}

function startMarquee(e) {
  isMarquee = true;
  const canvasPos = clientToCanvas(e.clientX, e.clientY);
  marqueeStart = { x: canvasPos.x, y: canvasPos.y, clientX: e.clientX, clientY: e.clientY };
  ensureMarqueeEl();
  updateMarqueeEl(e.clientX, e.clientY);
}

function ensureMarqueeEl() {
  if (marqueeEl) return;
  marqueeEl = document.createElement('div');
  marqueeEl.className = 'marquee-select';
  marqueeEl.style.cssText = `
    position: fixed;
    border: 1px solid var(--cyan, #7DCFFF);
    background: rgba(125, 207, 255, 0.12);
    pointer-events: none;
    z-index: 50;
    display: none;
  `;
  document.body.appendChild(marqueeEl);
}

function updateMarqueeEl(clientX, clientY) {
  if (!marqueeEl || !marqueeStart) return;
  const x1 = marqueeStart.clientX;
  const y1 = marqueeStart.clientY;
  const left = Math.min(x1, clientX);
  const top = Math.min(y1, clientY);
  const width = Math.abs(clientX - x1);
  const height = Math.abs(clientY - y1);
  marqueeEl.style.display = width > 2 || height > 2 ? 'block' : 'none';
  marqueeEl.style.left = left + 'px';
  marqueeEl.style.top = top + 'px';
  marqueeEl.style.width = width + 'px';
  marqueeEl.style.height = height + 'px';
}

function finishMarquee(e) {
  if (!marqueeStart) {
    isMarquee = false;
    return;
  }

  const end = clientToCanvas(e.clientX, e.clientY);
  const minX = Math.min(marqueeStart.x, end.x);
  const maxX = Math.max(marqueeStart.x, end.x);
  const minY = Math.min(marqueeStart.y, end.y);
  const maxY = Math.max(marqueeStart.y, end.y);

  const project = getState();
  const hit = [];
  for (const node of project.nodes) {
    // Collapsed parents hide children — they are not selectable via marquee
    if (isHiddenByCollapse(project, node.id)) continue;
    const x = node.position.x;
    const y = node.position.y;
    const w = node.width || 320;
    const h = node.height || 100;
    // Intersect node rect with marquee
    if (x + w >= minX && x <= maxX && y + h >= minY && y <= maxY) {
      hit.push(node.id);
    }
  }

  // Stable Y-then-X order for spatial predictability; selection-order chain still
  // uses click order via Ctrl multi-select. Marquee uses spatial order.
  hit.sort((aId, bId) => {
    const a = project.nodes.find(n => n.id === aId);
    const b = project.nodes.find(n => n.id === bId);
    if (a.position.y !== b.position.y) return a.position.y - b.position.y;
    return a.position.x - b.position.x;
  });

  const additive = e.ctrlKey || e.metaKey || e.shiftKey;
  if (additive) {
    const existing = getSelectedIds();
    const set = new Set(existing);
    for (const id of hit) set.add(id);
    setSelection([...existing.filter(id => set.has(id)), ...hit.filter(id => !existing.includes(id))]);
  } else {
    setSelection(hit);
  }

  window._selectedNode = getSelected();
  updateSelectionStyles(getSelectedIds());

  if (marqueeEl) {
    marqueeEl.style.display = 'none';
  }
  marqueeStart = null;
  isMarquee = false;
}

function onMouseDown(e) {
  if (e.button === 1) return;
  if (isMarquee) return;
  // Empty canvas is handled in capture (deselect + marquee/pan). Don't treat as node op.
  if (!isOnNodeChrome(e.target) && e.button === 0) return;
  if (isCanvasPanning()) return;

  const handle = e.target.closest('.handle');
  if (handle && e.button === 0) {
    e.stopPropagation();
    e.preventDefault();
    stopEditing();
    startConnection(handle, e);
    return;
  }

  // Collapse / settings / resize — leave to their own handlers
  if (e.target.closest('.collapse-btn, .node-settings-btn, .node-resize-handle')) {
    return;
  }

  const nodeWrapper = e.target.closest('[data-node-id]');
  if (nodeWrapper && e.button === 0) {
    const nodeId = nodeWrapper.dataset.nodeId;
    const projectCheck = getState();
    // Hidden children of collapsed containers are not interactive
    if (isHiddenByCollapse(projectCheck, nodeId)) return;

    const isEditingThis = getEditing() === nodeId;
    // Ctrl (Windows/Linux) or Cmd (Mac) toggles multi-select
    const additive = !!(e.ctrlKey || e.metaKey);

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
    e.preventDefault();

    pendingSingleSelectId = null;

    if (additive) {
      selectNode(nodeId, { additive: true });
      window._selectedNode = getSelected();
      updateSelectionStyles(getSelectedIds());
      if (leftEdit) onRender();
      // Ctrl/Cmd+click only toggles selection — no drag
      return;
    }

    const current = getSelectedIds();
    const clickedInMulti = current.length > 1 && current.includes(nodeId);

    if (clickedInMulti) {
      // Keep full multi-selection for a possible group drag.
      // If this turns out to be a click (no drag), mouseup selects only this node.
      pendingSingleSelectId = nodeId;
      window._selectedNode = nodeId;
    } else {
      // Fresh single selection (unselected node, or only one already selected)
      selectNode(nodeId);
      window._selectedNode = nodeId;
    }

    isDragging = true;
    dragAnchorId = nodeId;
    // Group drag if multi and clicked node is in the set; otherwise just this node.
    // Expand to descendants so containers move their children with them.
    const baseIds = clickedInMulti ? current.slice() : [nodeId];
    currentDragIds = getExpandedDragIds(baseIds);
    dragMoved = false;
    gestureStarted = false;
    dragOrigins = new Map();
    dragStartClient = { x: e.clientX, y: e.clientY };

    const project = getState();
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    for (const id of currentDragIds) {
      const node = project.nodes.find(n => n.id === id);
      if (node) {
        dragOrigins.set(id, { x: node.position.x, y: node.position.y });
      }
    }
    const anchor = project.nodes.find(n => n.id === nodeId);
    if (anchor) {
      dragOffset = {
        x: canvasPos.x - anchor.position.x,
        y: canvasPos.y - anchor.position.y
      };
    }

    // Shift + grab selection with any nested node → unparent if dropped outside
    const grabIds = clickedInMulti ? current.slice() : [nodeId];
    shiftUnparentIntent = !!(
      e.shiftKey &&
      grabIds.some(id => {
        const n = project.nodes.find(x => x.id === id);
        return n && n.parentId;
      })
    );

    if (leftEdit) onRender();
    else updateSelectionStyles(getSelectedIds());
    return;
  }
}

function onMouseMove(e) {
  if (isMarquee && marqueeStart) {
    updateMarqueeEl(e.clientX, e.clientY);
    return;
  }

  if (isResizing && resizeNodeId && resizeStart) {
    const project = getState();
    const zoom = project.viewport?.zoom || 1;
    const dw = (e.clientX - resizeStart.clientX) / zoom;
    const dh = (e.clientY - resizeStart.clientY) / zoom;
    doResizeNode(
      resizeNodeId,
      resizeStart.width + dw,
      resizeStart.height + dh
    );
    // Live size update on DOM without full re-render
    const nodeEl = document.querySelector(
      `[data-node-id="${resizeNodeId}"] > .node`
    );
    const node = getState().nodes.find(n => n.id === resizeNodeId);
    if (nodeEl && node) {
      nodeEl.style.width = node.width + 'px';
      nodeEl.style.height = node.height + 'px';
    }
    onRenderEdges();
    return;
  }

  if (isDragging && currentDragIds.length > 0 && dragAnchorId) {
    // Ignore tiny jitter so a click can still collapse multi-select
    if (dragStartClient && !dragMoved) {
      const dist = Math.hypot(
        e.clientX - dragStartClient.x,
        e.clientY - dragStartClient.y
      );
      if (dist < DRAG_THRESHOLD_PX) return;
    }

    if (!gestureStarted) {
      beginGesture();
      gestureStarted = true;
    }
    // Real drag started — keep multi-selection for group move
    if (dragMoved === false && pendingSingleSelectId) {
      pendingSingleSelectId = null;
    }
    dragMoved = true;
    // Allow pressing Shift mid-drag to arm unparent (any selected nested node)
    if (e.shiftKey) {
      const proj = getState();
      const intentIds =
        getSelectedIds().length > 0
          ? getSelectedIds()
          : dragAnchorId
            ? [dragAnchorId]
            : [];
      if (
        intentIds.some(id => {
          const n = proj.nodes.find(x => x.id === id);
          return n && n.parentId;
        })
      ) {
        shiftUnparentIntent = true;
      }
    }
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    const anchorOrigin = dragOrigins.get(dragAnchorId);
    if (!anchorOrigin) return;

    const newAnchorX = canvasPos.x - dragOffset.x;
    const newAnchorY = canvasPos.y - dragOffset.y;
    const dx = newAnchorX - anchorOrigin.x;
    const dy = newAnchorY - anchorOrigin.y;

    const positions = [];
    for (const id of currentDragIds) {
      const origin = dragOrigins.get(id);
      if (!origin) continue;
      const x = origin.x + dx;
      const y = origin.y + dy;
      positions.push({ id, x, y });
      updateNodePosition(id, x, y);
    }
    doMoveNodes(positions);
    onRenderEdges();

    // Single intentional free node: highlight insertable edge under node body
    // (not only cursor — title-bar grab sits far from the curve; ticket 4.12)
    const intentIds =
      getSelectedIds().length > 0
        ? getSelectedIds()
        : dragAnchorId
          ? [dragAnchorId]
          : [];
    if (intentIds.length === 1 && dragAnchorId) {
      updateInsertHover(canvasPos.x, canvasPos.y, intentIds[0]);
    } else {
      clearInsertTargetHighlight();
    }
    return;
  }

  if (isConnecting && currentConnectId) {
    // Arm Shift-create as soon as Shift is held mid-drag (not only at mouseup)
    if (e.shiftKey || shiftKeyHeld) connectCreateArmed = true;
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    const sourceNode = getState().nodes.find(n => n.id === currentConnectId);
    if (sourceNode) {
      const project = getState();
      const handle =
        connectHandleType === 'top'
          ? getTopHandle(sourceNode)
          : getBottomHandle(sourceNode, isHeadNode(project, sourceNode));
      createTempLine(handle.x, handle.y, canvasPos.x, canvasPos.y);
    }
  }
}

function onMouseUp(e) {
  if (isMarquee) {
    finishMarquee(e);
    return;
  }

  if (isResizing && resizeNodeId) {
    const node = getState().nodes.find(n => n.id === resizeNodeId);
    if (node) {
      commitResizeNode(resizeNodeId, node.width, node.height);
    }
    isResizing = false;
    resizeNodeId = null;
    resizeStart = null;
    onRender();
    return;
  }

  if (isDragging) {
    const dragIds = currentDragIds.slice();
    const didMove = dragMoved;
    const hadGesture = gestureStarted;
    const canvasPos = clientToCanvas(e.clientX, e.clientY);
    const collapseTo = pendingSingleSelectId;
    // Shift held at grab, during move, or at drop → arm unparent
    const wantUnparent = shiftUnparentIntent || e.shiftKey;

    if (dragIds.length > 0 && didMove) {
      const project = getState();
      const positions = dragIds.map(id => {
        const node = project.nodes.find(n => n.id === id);
        return node
          ? { id, x: node.position.x, y: node.position.y }
          : null;
      }).filter(Boolean);

      let didStructural = false;
      const intentional =
        getSelectedIds().length > 0 ? getSelectedIds() : [dragAnchorId];
      const onlyOneIntentional = intentional.length === 1;
      const draggedId =
        onlyOneIntentional
          ? intentional[0] || dragAnchorId
          : dragAnchorId;
      const dragged = draggedId
        ? getState().nodes.find(n => n.id === draggedId)
        : null;

      // Selected nested roots only (not expanded drag descendants)
      const nestedIntentional = intentional.filter(id => {
        const n = project.nodes.find(x => x.id === id);
        return n && n.parentId;
      });
      const oldParentIds = [
        ...new Set(
          nestedIntentional
            .map(id => project.nodes.find(x => x.id === id)?.parentId)
            .filter(Boolean)
        )
      ];

      // ── Shift-drag out of container → unparent (single or multi-select) ──
      // Snap WITHOUT fit first — fit would pull children back inside the well.
      if (wantUnparent && nestedIntentional.length > 0) {
        commitMoveNodes(positions, { skipFit: true });
        for (const p of positions) {
          updateNodePosition(p.id, snapToGrid(p.x), snapToGrid(p.y));
        }
        if (!hadGesture) beginGesture();
        const result = doUnparentIfOutsideInGesture(
          nestedIntentional,
          canvasPos
        );
        if (result.ok) {
          showToast(
            result.count > 1
              ? `Removed ${result.count} from container`
              : 'Removed from container'
          );
          didStructural = true;
          refitContainers(result.parentIds?.length ? result.parentIds : oldParentIds);
        } else {
          // Still inside — normal refit so the well stays clean
          refitContainers(oldParentIds);
        }
      } else {
        commitMoveNodes(positions);
        for (const p of positions) {
          updateNodePosition(p.id, snapToGrid(p.x), snapToGrid(p.y));
        }
      }

      // Prefer edge-insert (single free only), then nest into container
      // (single or multi-select intentional roots — ticket 4.13)
      if (!didStructural && dragAnchorId && !collapseTo) {
        const proj = getState();

        // 1) Drop onto a connection → insert into chain (single free intentional only)
        // Multi-select does not invent multi-insert; nest is the multi goal (4.13).
        if (onlyOneIntentional) {
          const freeForInsert =
            !!dragged &&
            !proj.edges.some(
              e => e.source === draggedId || e.target === draggedId
            );

          // Hit-test the dragged node body (center / vertical band), not only the
          // pointer — otherwise a normal title-bar grab never reaches the curve.
          const edgeId = findEdgeNearNode(
            proj,
            dragged,
            { x: canvasPos.x, y: canvasPos.y },
            36
          );
          if (edgeId) {
            if (!freeForInsert) {
              // Clear reason when over an edge but node is not free (do not sever)
              if (dragged && isHeadNode(proj, dragged)) {
                showToast('Head cannot be inserted mid-chain');
              } else {
                showToast('Node already has a connection');
              }
            } else {
              if (!hadGesture) beginGesture();
              const result = doInsertNodeOnEdge(draggedId, edgeId, {
                withUndo: false
              });
              if (result.ok) {
                showToast('Inserted into connection');
                didStructural = true;
              } else if (result.reason) {
                showToast(result.reason);
              }
            }
          }
        }

        // 2) Drop onto a node → nest every intentional selection root
        // Exclude full multi-selection + descendants so the group cannot nest into itself.
        if (!didStructural) {
          const exclude = new Set(dragIds);
          for (const id of intentional) {
            if (!id) continue;
            exclude.add(id);
            for (const d of getDescendantIds(getState(), id)) {
              exclude.add(d);
            }
          }
          const target = findNodeAtPoint(
            getState(),
            canvasPos.x,
            canvasPos.y,
            [...exclude]
          );
          if (target) {
            if (!hadGesture) beginGesture();
            // Batch API covers length-1 (delegates to single path) and multi
            const nestIds =
              intentional.length > 0
                ? intentional
                : draggedId
                  ? [draggedId]
                  : [];
            const result = doReparentManyOntoInGesture(nestIds, target.id);
            if (result.ok) {
              const n = result.count != null ? result.count : nestIds.length;
              showToast(
                n > 1
                  ? `Nested ${n} into container`
                  : 'Nested into container'
              );
              didStructural = true;
            } else if (result.reason) {
              showToast(result.reason);
            }
          }
        }
      }

      void didStructural;
      clearInsertTargetHighlight();
      onRender();
    } else if (collapseTo) {
      // Click (no drag) on a node inside a multi-selection → select only that node
      selectNode(collapseTo);
      window._selectedNode = collapseTo;
      updateSelectionStyles([collapseTo]);
      clearInsertTargetHighlight();
    } else {
      clearInsertTargetHighlight();
    }

    isDragging = false;
    currentDragIds = [];
    dragOrigins = new Map();
    dragAnchorId = null;
    dragMoved = false;
    gestureStarted = false;
    pendingSingleSelectId = null;
    dragStartClient = null;
    shiftUnparentIntent = false;
    return;
  }

  if (isConnecting) {
    finishConnection(e);
    removeTempLine();
    isConnecting = false;
    currentConnectId = null;
    connectHandleType = null;
    connectCreateArmed = false;
  }
}

/**
 * Highlight an edge under the dragged node if it can be inserted on that edge.
 * Uses node body samples + pointer (ticket 4.12).
 */
function updateInsertHover(canvasX, canvasY, nodeId) {
  const project = getState();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) {
    clearInsertTargetHighlight();
    return;
  }
  if (isHeadNode(project, node)) {
    clearInsertTargetHighlight();
    return;
  }
  const hasIn = project.edges.some(e => e.target === nodeId);
  const hasOut = project.edges.some(e => e.source === nodeId);
  if (hasIn || hasOut) {
    clearInsertTargetHighlight();
    return;
  }

  const edgeId = findEdgeNearNode(
    project,
    node,
    { x: canvasX, y: canvasY },
    36
  );
  if (!edgeId) {
    clearInsertTargetHighlight();
    return;
  }
  const edge = project.edges.find(e => e.id === edgeId);
  if (!edge) {
    clearInsertTargetHighlight();
    return;
  }
  // Don't highlight if node is already an endpoint
  if (edge.source === nodeId || edge.target === nodeId) {
    clearInsertTargetHighlight();
    return;
  }
  setInsertTargetEdge(edgeId);
}

function finishConnection(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const handle = el?.closest?.('.handle');
  const wantCreate = wantsConnectCreate(e);

  // Valid opposite handle on a *different* node → normal connect only
  // (Shift must not invent a second node when a real target handle is hit).
  if (handle) {
    const otherId = handle.dataset.nodeId;
    const otherType = handle.dataset.handleType;
    if (otherId && otherId !== currentConnectId) {
      let sourceId = null;
      let targetId = null;

      if (connectHandleType === 'bottom' && otherType === 'top') {
        sourceId = currentConnectId;
        targetId = otherId;
      } else if (connectHandleType === 'top' && otherType === 'bottom') {
        sourceId = otherId;
        targetId = currentConnectId;
      }

      if (sourceId && targetId) {
        const result = tryConnect(sourceId, targetId);
        if (result.ok) {
          onRender();
        } else if (result.reason) {
          showToast(result.reason);
        }
        return;
      }
      // Wrong polarity handle (e.g. bottom→bottom): fall through to Shift-create
      // if armed, otherwise cancel.
    } else if (!wantCreate) {
      // Released on own handle / origin without create intent → cancel
      return;
    }
    // Own handle + Shift-create intent → create at drop point (fall through)
  }

  // Not a successful handle connect: Shift intent → create + connect (ticket 4.14).
  // Plain release cancels so users can abort or rearrange before connecting.
  if (!wantCreate) return;
  if (!currentConnectId || !connectHandleType) return;

  // Do not spawn under chrome panels (code view / menus). Node bodies and
  // empty canvas both allowed so container wells and near-misses still work.
  if (
    el?.closest?.(
      '.code-view-panel, .top-bar, .sidebar, .context-menu, .node-settings-menu'
    )
  ) {
    return;
  }

  const canvasPos = clientToCanvas(e.clientX, e.clientY);
  // Place node so the drop point is near the connected handle (top-center for
  // bottom→new, bottom-center for top→new) rather than raw top-left.
  let placeX = canvasPos.x - DEFAULT_NODE_W / 2;
  let placeY = canvasPos.y;
  if (connectHandleType === 'top') {
    // New node is the source above the drop; put its bottom near the cursor
    placeY = canvasPos.y - DEFAULT_NODE_H;
  }

  const result = doCreateAndConnectFromHandle(
    currentConnectId,
    connectHandleType,
    placeX,
    placeY
  );
  if (result.ok) {
    window._selectedNode = result.node?.id || null;
    showToast('Node created');
    onRender();
  } else if (result.reason) {
    showToast(result.reason);
  }
}

function startConnection(handleEl, downEvent = null) {
  const nodeId = handleEl.dataset.nodeId;
  const handleType = handleEl.dataset.handleType;
  const project = getState();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return;
  if (isHeadNode(project, node) && handleType === 'top') return;

  isConnecting = true;
  currentConnectId = nodeId;
  connectHandleType = handleType;
  // Shift already down at grab (Shift → drag handle → release) arms create
  connectCreateArmed = !!(
    shiftKeyHeld ||
    (downEvent && (downEvent.shiftKey || downEvent.getModifierState?.('Shift')))
  );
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
    const current = getSelectedIds();
    // Right-click on unselected node → single select; on selected → keep multi
    if (!current.includes(nodeId)) {
      selectNode(nodeId);
    } else {
      setSelection([...current.filter(id => id !== nodeId), nodeId]);
    }
    window._selectedNode = getSelected();
    updateSelectionStyles(getSelectedIds());
    if (window._showContextMenu) {
      const project = getState();
      const ids = getSelectedIds();
      const ctxNode = project.nodes.find(n => n.id === nodeId);
      window._showContextMenu(e.clientX, e.clientY, nodeId, {
        isHead: isHeadNode(project, nodeId),
        isActiveHead: project.activeHeadId === nodeId,
        isContainer: !!(ctxNode && ctxNode.isContainer),
        isChild: !!(ctxNode && ctxNode.parentId),
        applyIndentation: ctxNode ? ctxNode.applyIndentation !== false : true,
        codeSpacing: getHeadAssemblySettings(nodeId).codeSpacing,
        activeDocumentType: getDocumentType(project.activeHeadId),
        headDocumentType: isHeadNode(project, nodeId)
          ? getDocumentType(nodeId)
          : null,
        jsonIsArray: getJsonIsArray(nodeId),
        yamlIsSequence: getYamlIsSequence(nodeId),
        selectionCount: ids.length,
        selectedIds: ids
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
