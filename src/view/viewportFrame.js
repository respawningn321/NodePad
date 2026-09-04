/**
 * Viewport framing — fit useful work (selection, Active path, or visible nodes).
 * Pure camera math + target policy. Canvas apply lives in canvas.js.
 */

import { getNodeVisualHeight } from '../model/portGeometry.js';
import { getReachableNodes } from '../model/assembler.js';
import { isHeadNode, isHiddenOnCanvas } from '../model/node.js';

export const FRAME_PADDING = 48;
export const FRAME_ZOOM_MIN = 0.25;
export const FRAME_ZOOM_MAX = 2.5;

/**
 * Axis-aligned union of node frames in world space.
 * @param {object[]} nodes
 * @param {object} [project] used for Head collapsed height
 * @returns {{ x: number, y: number, width: number, height: number }|null}
 */
export function unionNodeBounds(nodes, project) {
  if (!nodes || nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let any = false;
  for (const node of nodes) {
    if (!node) continue;
    const x = Number(node.position?.x) || 0;
    const y = Number(node.position?.y) || 0;
    const w = Number(node.width) || 0;
    const isHead = project ? isHeadNode(project, node) : !!node.isHead;
    const h = getNodeVisualHeight(node, isHead);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
    any = true;
  }
  if (!any) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Viewport that fits `bounds` in `view`, padded and zoom-clamped.
 * World point (wx, wy) maps to (x + wx * zoom, y + wy * zoom).
 * @param {{ x?: number, y?: number, width?: number, height?: number }} bounds
 * @param {{ width?: number, height?: number }} view
 * @param {{ padding?: number, minZoom?: number, maxZoom?: number }} [opts]
 * @returns {{ x: number, y: number, zoom: number }}
 */
export function frameViewport(bounds, view, opts = {}) {
  const padding = Number.isFinite(opts.padding) ? opts.padding : FRAME_PADDING;
  const minZoom = Number.isFinite(opts.minZoom) ? opts.minZoom : FRAME_ZOOM_MIN;
  const maxZoom = Number.isFinite(opts.maxZoom) ? opts.maxZoom : FRAME_ZOOM_MAX;
  const viewW = Number(view?.width) || 0;
  const viewH = Number(view?.height) || 0;
  const bx = Number(bounds?.x) || 0;
  const by = Number(bounds?.y) || 0;
  const bw = Math.max(0, Number(bounds?.width) || 0);
  const bh = Math.max(0, Number(bounds?.height) || 0);

  const worldW = Math.max(bw + padding * 2, 1);
  const worldH = Math.max(bh + padding * 2, 1);
  let zoom = 1;
  if (viewW > 0 && viewH > 0) {
    zoom = Math.min(viewW / worldW, viewH / worldH);
  }
  zoom = Math.max(minZoom, Math.min(maxZoom, zoom));

  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  return {
    x: viewW / 2 - cx * zoom,
    y: viewH / 2 - cy * zoom,
    zoom
  };
}

/**
 * Choose what to frame: selection, else Active path, else visible canvas nodes.
 * @param {object} project
 * @param {string[]} [selectedIds]
 * @returns {{ nodes: object[], scope: 'selection'|'active-path'|'visible'|'empty' }}
 */
export function pickFrameNodes(project, selectedIds = []) {
  const nodes = project?.nodes || [];
  const wanted = new Set(selectedIds || []);
  if (wanted.size) {
    const selected = nodes.filter((n) => wanted.has(n.id));
    if (selected.length) return { nodes: selected, scope: 'selection' };
  }

  const reachable = getReachableNodes(project);
  if (reachable.size) {
    const path = nodes.filter(
      (n) => reachable.has(n.id) && !isHiddenOnCanvas(project, n)
    );
    if (path.length) return { nodes: path, scope: 'active-path' };
  }

  const visible = nodes.filter((n) => !isHiddenOnCanvas(project, n));
  if (visible.length) return { nodes: visible, scope: 'visible' };
  return { nodes: [], scope: 'empty' };
}

/**
 * Compute a framed viewport for the current project + selection.
 * @param {{
 *   project: object,
 *   selectedIds?: string[],
 *   viewWidth: number,
 *   viewHeight: number,
 *   padding?: number
 * }} args
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   scope: 'selection'|'active-path'|'visible'|'empty',
 *   viewport?: { x: number, y: number, zoom: number }
 * }}
 */
export function computeFrame({
  project,
  selectedIds = [],
  viewWidth,
  viewHeight,
  padding
} = {}) {
  const picked = pickFrameNodes(project, selectedIds);
  if (!picked.nodes.length) {
    return { ok: false, reason: 'empty', scope: 'empty' };
  }
  const bounds = unionNodeBounds(picked.nodes, project);
  if (!bounds) return { ok: false, reason: 'empty', scope: picked.scope };
  return {
    ok: true,
    scope: picked.scope,
    viewport: frameViewport(bounds, { width: viewWidth, height: viewHeight }, {
      padding
    })
  };
}

/**
 * Discoverable chrome for the Frame action (sidebar icon for now).
 * @returns {{ id: string, label: string, hint: string }}
 */
export function getFrameAction() {
  return {
    id: 'btn-frame',
    label: 'Frame',
    hint: 'Fit selection in view. If nothing is selected, frames the Active path (or all visible nodes).'
  };
}
