/**
 * Canvas — pan, zoom, grid
 * Left-drag on empty canvas pans; middle-drag always pans.
 * Shift+left-drag marquee is handled by pointer.js (suppresses pan).
 */

import { isEmptyStateTarget } from './emptyState.js';

let viewport = { x: 0, y: 0, zoom: 1 };
let isPanning = false;
let panStart = { x: 0, y: 0 };
let canvasEl, wrapperEl, gridEl;
let onViewportChange = null;
/** When true, Shift+drag marquee owns the gesture — do not pan. */
let suppressNextEmptyPan = false;

/** Initialize the canvas */
export function initCanvas(canvasElement, wrapperElement, gridElement, viewportChangeCb) {
  canvasEl = canvasElement;
  wrapperEl = wrapperElement;
  gridEl = gridElement;
  onViewportChange = viewportChangeCb || null;

  canvasEl.addEventListener('mousedown', onMouseDown);
  canvasEl.addEventListener('wheel', onWheel, { passive: false });
  canvasEl.addEventListener('auxclick', (e) => {
    if (e.button === 1) e.preventDefault();
  });
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
}

function isInteractiveTarget(target) {
  if (isEmptyStateTarget(target)) return true;
  return !!target?.closest?.(
    '[data-node-id], .handle, .edge, .edge-hit, .edge-disconnect, .node, .context-menu, .node-settings-menu, .code-view-panel, .top-bar, .sidebar, .marquee-select'
  );
}

/**
 * Pointer layer calls this before starting marquee so canvas left-drag
 * does not also pan. Cleared on mouseup.
 */
export function beginMarqueeSuppressPan() {
  suppressNextEmptyPan = true;
}

/** @deprecated Space-pan removed; kept so old imports don't break. */
export function isSpaceHeld() {
  return false;
}

function onMouseDown(e) {
  // Middle mouse always pans
  if (e.button === 1) {
    beginPan(e);
    e.preventDefault();
    return;
  }

  // Left-drag empty canvas pans (unless Shift-marquee suppressed it)
  if (e.button === 0 && !isInteractiveTarget(e.target)) {
    if (suppressNextEmptyPan) return;
    beginPan(e);
    e.preventDefault();
  }
}

function beginPan(e) {
  isPanning = true;
  panStart = { x: e.clientX - viewport.x, y: e.clientY - viewport.y };
  // Keep default arrow cursor (no grab hand)
  if (canvasEl) canvasEl.style.cursor = 'default';
}

function onMouseMove(e) {
  if (!isPanning) return;
  viewport.x = e.clientX - panStart.x;
  viewport.y = e.clientY - panStart.y;
  applyViewport();
  notifyViewport();
}

function onMouseUp() {
  suppressNextEmptyPan = false;
  if (isPanning) {
    isPanning = false;
    if (canvasEl) canvasEl.style.cursor = 'default';
    notifyViewport();
  }
}

function onWheel(e) {
  e.preventDefault();
  const delta = e.deltaY > 0 ? 0.9 : 1.1;
  const newZoom = Math.max(0.25, Math.min(2.5, viewport.zoom * delta));

  const rect = canvasEl.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;

  viewport.x = mx - (mx - viewport.x) * (newZoom / viewport.zoom);
  viewport.y = my - (my - viewport.y) * (newZoom / viewport.zoom);
  viewport.zoom = newZoom;

  applyViewport();
  notifyViewport();
}

function applyViewport() {
  if (!wrapperEl) return;
  wrapperEl.style.transform = `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`;
  if (gridEl) {
    const gridSize = 20 * viewport.zoom;
    gridEl.style.backgroundSize = `${gridSize}px ${gridSize}px`;
    gridEl.style.backgroundPosition = `${viewport.x % gridSize}px ${viewport.y % gridSize}px`;
  }
}

function notifyViewport() {
  if (onViewportChange) onViewportChange({ ...viewport });
}

export function getViewport() {
  return { ...viewport };
}

export function setViewport(vp) {
  viewport = {
    x: vp?.x ?? 0,
    y: vp?.y ?? 0,
    zoom: Math.max(0.25, Math.min(2.5, vp?.zoom ?? 1))
  };
  applyViewport();
}

export function clientToCanvas(clientX, clientY) {
  const rect = canvasEl.getBoundingClientRect();
  return {
    x: (clientX - rect.left - viewport.x) / viewport.zoom,
    y: (clientY - rect.top - viewport.y) / viewport.zoom
  };
}

export function setZoom(zoom) {
  viewport.zoom = Math.max(0.25, Math.min(2.5, zoom));
  applyViewport();
  notifyViewport();
}

export function resetView() {
  viewport = { x: 0, y: 0, zoom: 1 };
  applyViewport();
  notifyViewport();
}

export function isCanvasPanning() {
  return isPanning;
}
