/**
 * Connection Layer — SVG connections + routing + disconnect affordance
 */

import { getReachableNodes } from '../model/assembler.js';
import { isHeadNode, isEdgeDrawnOnCanvas } from '../model/node.js';
import { getDescendantIds } from '../model/hierarchy.js';
import { isDocumentPathEdge, edgeVisualKind } from '../model/layers.js';
import {
  getBottomHandle,
  getTopHandle,
  getFlowHandle,
  contextEdgeRoute
} from '../utils.js';
import { isFlowPathEdge, edgeSourcePort, edgeTargetPort } from '../model/edge.js';

const COLORS = {
  cyan: '#7DCFFF',
  white: '#C0CAF5',
  panel: '#24283B',
  danger: '#F7768E',
  orange: '#FF9E64',
  yellow: '#E0AF68',
  purple: '#9D7CD8'
};

let svgEl;
let tempLineEl = null;
let onEdgeClick = null;
let hoverEdgeId = null;
let disconnectIconEl = null;
let hoverPathEl = null;
/** Edge id highlighted as insert drop target while dragging a free node */
let insertTargetEdgeId = null;

/** Initialize the connection layer */
export function initConnectionLayer(wrapperEl, edgeClickCb) {
  // Reuse existing SVG if main already created one
  svgEl = wrapperEl.querySelector('svg.connection-layer');
  if (!svgEl) {
    svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.classList.add('connection-layer');
    wrapperEl.insertBefore(svgEl, wrapperEl.firstChild);
  }
  onEdgeClick = edgeClickCb || null;
}

/**
 * Render all edges.
 * @param {object} project
 * @param {Set<string>} [reachable] optional precomputed set (ticket 4.6)
 */
function ensureFlowArrowMarker() {
  if (!svgEl) return;
  let defs = svgEl.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svgEl.appendChild(defs);
  }
  if (svgEl.querySelector('#flow-arrow')) return;
  const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
  marker.setAttribute('id', 'flow-arrow');
  marker.setAttribute('viewBox', '0 0 10 10');
  marker.setAttribute('refX', '9');
  marker.setAttribute('refY', '5');
  marker.setAttribute('markerWidth', '7');
  marker.setAttribute('markerHeight', '7');
  marker.setAttribute('orient', 'auto');
  const tip = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  tip.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
  tip.setAttribute('fill', COLORS.purple);
  marker.appendChild(tip);
  defs.appendChild(marker);
}

export function renderEdges(project, reachable = null) {
  if (!svgEl) return;
  const prevHover = hoverEdgeId;
  clearHoverState();
  svgEl.innerHTML = '';
  ensureFlowArrowMarker();

  if (!reachable) reachable = getReachableNodes(project);
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));

  for (const edge of project.edges) {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);
    if (!sourceNode || !targetNode) continue;
    const kind = edgeVisualKind(project, edge);
    if (!isEdgeDrawnOnCanvas(project, edge)) continue;

    const isAttach = kind === 'attach';
    const isLink = kind === 'link';
    const isFlow = !isAttach && !isLink && isFlowPathEdge(edge);
    const sideRouted = isAttach || isLink;
    const route = sideRouted
      ? contextEdgeRoute(sourceNode, targetNode, {
          fromIsHead: isHeadNode(project, sourceNode),
          toIsHead: isHeadNode(project, targetNode)
        })
      : null;
    const from = sideRouted
      ? route.from
      : isFlow
        ? getFlowHandle(
            sourceNode,
            isHeadNode(project, sourceNode),
            edgeSourcePort(edge)
          )
        : getBottomHandle(sourceNode, isHeadNode(project, sourceNode));
    const to = sideRouted
      ? route.to
      : isFlow
        ? getFlowHandle(
            targetNode,
            isHeadNode(project, targetNode),
            edgeTargetPort(edge)
          )
        : getTopHandle(targetNode);
    const isActive = !sideRouted && reachable.has(edge.source) && reachable.has(edge.target);
    const d = sideRouted || isFlow ? createSidePath(from, to) : createConnectionPath(from, to);
    const mid =
      sideRouted || isFlow
        ? attachBezierPoint(from, to, 0.5)
        : cubicBezierPoint(from, to, 0.5);

    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.classList.add('edge-group');
    group.dataset.edgeId = edge.id;

    const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    pathEl.setAttribute('d', d);
    pathEl.setAttribute(
      'class',
      isAttach
        ? 'edge attach'
        : isLink
          ? 'edge link'
          : isFlow
            ? `edge flow ${isActive ? 'active' : 'inactive'}`
            : `edge ${isActive ? 'active' : 'inactive'}`
    );
    pathEl.dataset.edgeId = edge.id;

    if (isAttach) {
      pathEl.style.stroke = COLORS.orange;
      pathEl.style.fill = 'none';
      pathEl.style.strokeWidth = '1.75px';
      pathEl.style.strokeDasharray = '5,4';
      pathEl.style.opacity = '0.9';
    } else if (isLink) {
      pathEl.style.stroke = COLORS.yellow;
      pathEl.style.fill = 'none';
      pathEl.style.strokeWidth = '1.75px';
      pathEl.style.strokeDasharray = '2,4';
      pathEl.style.opacity = '0.95';
    } else if (isFlow) {
      pathEl.style.stroke = COLORS.purple;
      pathEl.style.fill = 'none';
      pathEl.style.strokeWidth = isActive ? '2px' : '1.5px';
      pathEl.style.opacity = isActive ? '1' : '0.7';
      pathEl.setAttribute('marker-end', 'url(#flow-arrow)');
    } else if (isActive) {
      pathEl.style.stroke = COLORS.cyan;
      pathEl.style.fill = 'none';
      pathEl.style.strokeWidth = '2px';
    } else {
      pathEl.style.stroke = COLORS.white;
      pathEl.style.fill = 'none';
      pathEl.style.strokeWidth = '1.5px';
      pathEl.style.strokeDasharray = '6,4';
      pathEl.style.opacity = '0.55';
    }

    pathEl.style.pointerEvents = 'none';

    // Hit-friendly invisible wider stroke
    const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    hit.setAttribute('d', d);
    hit.classList.add('edge-hit');
    hit.dataset.edgeId = edge.id;
    hit.style.fill = 'none';
    hit.style.stroke = 'transparent';
    hit.style.strokeWidth = '14px';
    hit.style.pointerEvents = 'stroke';
    hit.style.cursor = 'pointer';
    hit.setAttribute(
      'title',
      isAttach ? 'Click to detach' : isLink ? 'Click to unlink' : 'Click to disconnect'
    );

    const removeEdge = (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (onEdgeClick) onEdgeClick(edge.id);
    };

    hit.addEventListener('click', removeEdge);
    hit.addEventListener('mouseenter', () => {
      showEdgeHover(edge.id, pathEl, mid, isActive);
    });
    hit.addEventListener('mouseleave', (e) => {
      // Keep hover if moving onto the disconnect icon
      const related = e.relatedTarget;
      if (related && (related.closest?.('.edge-disconnect') || related.classList?.contains?.('edge-disconnect'))) {
        return;
      }
      if (hoverEdgeId === edge.id) clearHoverState();
    });

    group.appendChild(hit);
    group.appendChild(pathEl);
    svgEl.appendChild(group);
  }

  // Restore hover if the same edge still exists after re-render
  if (prevHover && project.edges.some(e => e.id === prevHover)) {
    const pathEl = svgEl.querySelector(`.edge[data-edge-id="${prevHover}"]`);
    if (pathEl) {
      const edge = project.edges.find(e => e.id === prevHover);
      const sourceNode = nodeMap.get(edge.source);
      const targetNode = nodeMap.get(edge.target);
      if (sourceNode && targetNode) {
        const kind = edgeVisualKind(project, edge);
        const isAttach = kind === 'attach';
        const isLink = kind === 'link';
        const isFlow = !isAttach && !isLink && isFlowPathEdge(edge);
        const sideRouted = isAttach || isLink;
        const route = sideRouted
          ? contextEdgeRoute(sourceNode, targetNode, {
              fromIsHead: isHeadNode(project, sourceNode),
              toIsHead: isHeadNode(project, targetNode)
            })
          : null;
        const from = sideRouted
          ? route.from
          : isFlow
            ? getFlowHandle(
                sourceNode,
                isHeadNode(project, sourceNode),
                edgeSourcePort(edge)
              )
            : getBottomHandle(sourceNode, isHeadNode(project, sourceNode));
        const to = sideRouted
          ? route.to
          : isFlow
            ? getFlowHandle(
                targetNode,
                isHeadNode(project, targetNode),
                edgeTargetPort(edge)
              )
            : getTopHandle(targetNode);
        const mid =
          sideRouted || isFlow
            ? attachBezierPoint(from, to, 0.5)
            : cubicBezierPoint(from, to, 0.5);
        const isActive =
          !sideRouted && reachable.has(edge.source) && reachable.has(edge.target);
        showEdgeHover(prevHover, pathEl, mid, isActive);
      }
    }
  }

  // Re-apply insert-target highlight (edge DOM is rebuilt every drag frame)
  if (insertTargetEdgeId && project.edges.some(e => e.id === insertTargetEdgeId)) {
    const keepId = insertTargetEdgeId;
    insertTargetEdgeId = null; // setInsertTargetEdge clears then sets
    setInsertTargetEdge(keepId);
  }
}

function showEdgeHover(edgeId, pathEl, mid, isActive) {
  clearHoverState(false);
  hoverEdgeId = edgeId;
  hoverPathEl = pathEl;
  pathEl.classList.add('edge-hover');
  pathEl.style.strokeWidth = isActive ? '3.5px' : '3px';
  pathEl.style.opacity = '1';
  const accent = pathEl.classList.contains('attach')
    ? COLORS.orange
    : pathEl.classList.contains('link')
      ? COLORS.yellow
      : pathEl.classList.contains('flow')
        ? COLORS.purple
        : COLORS.cyan;

  disconnectIconEl = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  disconnectIconEl.classList.add('edge-disconnect');
  disconnectIconEl.dataset.edgeId = edgeId;
  disconnectIconEl.style.cursor = 'pointer';
  disconnectIconEl.setAttribute('pointer-events', 'all');

  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  bg.setAttribute('cx', String(mid.x));
  bg.setAttribute('cy', String(mid.y));
  bg.setAttribute('r', '11');
  bg.setAttribute('fill', COLORS.panel);
  bg.setAttribute('stroke', accent);
  bg.setAttribute('stroke-width', '1.5');

  // Scissors (two simple arcs + pivot) — readable at small size
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  icon.setAttribute('transform', `translate(${mid.x}, ${mid.y})`);

  const blade1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  blade1.setAttribute(
    'd',
    'M -5 -4 L 1 1 M -5 4 L 1 -1 M 1 1 L 5 4 M 1 -1 L 5 -4'
  );
  blade1.setAttribute('stroke', accent);
  blade1.setAttribute('stroke-width', '1.6');
  blade1.setAttribute('stroke-linecap', 'round');
  blade1.setAttribute('fill', 'none');

  const pivot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  pivot.setAttribute('cx', '1');
  pivot.setAttribute('cy', '0');
  pivot.setAttribute('r', '1.4');
  pivot.setAttribute('fill', accent);

  icon.appendChild(blade1);
  icon.appendChild(pivot);

  // Accessible × fallback text (screen readers / tooltip)
  const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
  title.textContent = pathEl.classList.contains('attach')
    ? 'Click to detach'
    : pathEl.classList.contains('link')
      ? 'Click to unlink'
      : 'Click to disconnect';
  disconnectIconEl.appendChild(title);
  disconnectIconEl.appendChild(bg);
  disconnectIconEl.appendChild(icon);

  const removeEdge = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (onEdgeClick) onEdgeClick(edgeId);
  };
  disconnectIconEl.addEventListener('click', removeEdge);
  disconnectIconEl.addEventListener('mouseleave', () => {
    if (hoverEdgeId === edgeId) clearHoverState();
  });

  svgEl.appendChild(disconnectIconEl);
}

function clearHoverState(resetId = true) {
  if (hoverPathEl) {
    hoverPathEl.classList.remove('edge-hover');
    // Restore stroke from class via inline clear of thickness override
    if (hoverPathEl.classList.contains('attach')) {
      hoverPathEl.style.strokeWidth = '1.75px';
      hoverPathEl.style.opacity = '0.9';
    } else if (hoverPathEl.classList.contains('link')) {
      hoverPathEl.style.strokeWidth = '1.75px';
      hoverPathEl.style.opacity = '0.95';
    } else if (hoverPathEl.classList.contains('flow')) {
      hoverPathEl.style.strokeWidth = hoverPathEl.classList.contains('active')
        ? '2px'
        : '1.5px';
      hoverPathEl.style.opacity = hoverPathEl.classList.contains('active')
        ? '1'
        : '0.7';
    } else if (hoverPathEl.classList.contains('active')) {
      hoverPathEl.style.strokeWidth = '2px';
    } else {
      hoverPathEl.style.strokeWidth = '1.5px';
      hoverPathEl.style.opacity = '0.55';
    }
    hoverPathEl = null;
  }
  if (disconnectIconEl) {
    disconnectIconEl.remove();
    disconnectIconEl = null;
  }
  if (resetId) hoverEdgeId = null;
}

/**
 * Find the nearest edge to one or more canvas-space sample points (drag-to-insert).
 * Samples the same cubic used for rendering. Uses strict &lt; threshold so a point
 * exactly on the boundary does not match (avoids sticky far hits).
 * @param {object} project
 * @param {{ x: number, y: number }[]} points
 * @param {number} [threshold]
 * @returns {string|null} edge id
 */
export function findEdgeNearPoints(project, points, threshold = 20, opts = {}) {
  if (!project?.edges?.length || !points?.length) return null;
  const exclude = opts.excludeNodeIds instanceof Set
    ? opts.excludeNodeIds
    : new Set(opts.excludeNodeIds || []);
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  let bestId = null;
  let bestDist = threshold;

  for (const edge of project.edges) {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);
    if (!sourceNode || !targetNode) continue;
    if (!isDocumentPathEdge(edge)) continue;
    if (isFlowPathEdge(edge)) continue;
    if (exclude.has(edge.source) || exclude.has(edge.target)) continue;
    if (!isEdgeDrawnOnCanvas(project, edge)) continue;
    const from = getBottomHandle(sourceNode, isHeadNode(project, sourceNode));
    const to = getTopHandle(targetNode);

    // Dense sample along the curve
    for (let i = 0; i <= 24; i++) {
      const p = cubicBezierPoint(from, to, i / 24);
      for (const pt of points) {
        if (pt == null || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
        const dx = p.x - pt.x;
        const dy = p.y - pt.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < bestDist) {
          bestDist = d;
          bestId = edge.id;
        }
      }
    }
  }
  return bestId;
}

/**
 * Find the nearest edge to a canvas-space point (for drag-to-insert).
 * @returns {string|null} edge id
 */
export function findEdgeNearPoint(project, x, y, threshold = 20) {
  return findEdgeNearPoints(project, [{ x, y }], threshold);
}

/**
 * Sample points on a dragged node used for insert hit-testing.
 * Cursor alone is not enough: grabbing the title bar leaves the pointer far
 * above the edge while the node body covers the mid-segment (ticket 4.12).
 * @param {object} node
 * @param {{ x: number, y: number }|null} [cursor] optional pointer in canvas space
 * @returns {{ x: number, y: number }[]}
 */
export function insertHitSamplesForNode(node, cursor = null) {
  const samples = [];
  if (cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
    samples.push({ x: cursor.x, y: cursor.y });
  }
  if (!node || !node.position) return samples;

  const w = Number.isFinite(node.width) ? node.width : 320;
  const h = Number.isFinite(node.height) ? node.height : 160;
  const x0 = node.position.x;
  const y0 = node.position.y;
  const cx = x0 + w / 2;

  // Center + vertical band through the body (covers typical top-to-bottom edges)
  samples.push({ x: cx, y: y0 + h * 0.5 });
  samples.push({ x: cx, y: y0 + h * 0.3 });
  samples.push({ x: cx, y: y0 + h * 0.7 });
  // Left / right midpoints help when the chain is slightly offset horizontally
  samples.push({ x: x0 + w * 0.25, y: y0 + h * 0.5 });
  samples.push({ x: x0 + w * 0.75, y: y0 + h * 0.5 });
  return samples;
}

/**
 * Nearest insertable edge under a dragged node (body samples + optional cursor).
 * Slightly larger default threshold than pure cursor hit-testing.
 * @returns {string|null} edge id
 */
export function findEdgeNearNode(project, node, cursor = null, threshold = 36) {
  const samples = insertHitSamplesForNode(node, cursor);
  const exclude = new Set();
  if (node?.id) {
    exclude.add(node.id);
    for (const id of getDescendantIds(project, node.id)) exclude.add(id);
  }
  return findEdgeNearPoints(project, samples, threshold, { excludeNodeIds: exclude });
}

/** Visual highlight while dragging a node over an insertable edge */
export function setInsertTargetEdge(edgeId) {
  // Always re-apply: edge DOM is rebuilt on every drag frame via renderEdges
  clearInsertTargetHighlight();
  insertTargetEdgeId = edgeId || null;
  if (!insertTargetEdgeId || !svgEl) return;
  const pathEl = svgEl.querySelector(`.edge[data-edge-id="${insertTargetEdgeId}"]`);
  if (pathEl) {
    pathEl.classList.add('edge-insert-target');
    pathEl.style.strokeWidth = '4px';
    pathEl.style.opacity = '1';
    pathEl.style.stroke = COLORS.cyan;
    pathEl.style.filter = 'drop-shadow(0 0 6px rgba(125, 207, 255, 0.85))';
  }
}

export function clearInsertTargetHighlight() {
  if (!svgEl) {
    insertTargetEdgeId = null;
    return;
  }
  svgEl.querySelectorAll('.edge-insert-target').forEach(pathEl => {
    pathEl.classList.remove('edge-insert-target');
    pathEl.style.filter = '';
    if (pathEl.classList.contains('active')) {
      pathEl.style.strokeWidth = '2px';
      pathEl.style.stroke = COLORS.cyan;
      pathEl.style.opacity = '1';
    } else {
      pathEl.style.strokeWidth = '1.5px';
      pathEl.style.stroke = COLORS.white;
      pathEl.style.opacity = '0.55';
    }
  });
  insertTargetEdgeId = null;
}

export function getInsertTargetEdge() {
  return insertTargetEdgeId;
}

/** Temporary connection line while dragging. kind: 'path' | 'attach' | 'link' | 'flow' */
export function createTempLine(startX, startY, endX, endY, kind = 'path') {
  if (!svgEl) return null;

  const from = { x: startX, y: startY };
  const to = { x: endX, y: endY };
  const sideRouted = kind === 'attach' || kind === 'link' || kind === 'flow';
  const d = sideRouted ? createSidePath(from, to) : createConnectionPath(from, to);
  const stroke =
    kind === 'link'
      ? COLORS.yellow
      : kind === 'attach'
        ? COLORS.orange
        : kind === 'flow'
          ? COLORS.purple
          : COLORS.cyan;
  const dash = kind === 'link' ? '2,4' : kind === 'attach' ? '5,4' : '4,4';

  if (tempLineEl) {
    tempLineEl.setAttribute('d', d);
    tempLineEl.style.stroke = stroke;
    tempLineEl.style.strokeDasharray = dash;
    return tempLineEl;
  }

  tempLineEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  tempLineEl.setAttribute('d', d);
  tempLineEl.style.cssText = `
    stroke: ${stroke};
    stroke-width: 2px;
    fill: none;
    opacity: 0.75;
    pointer-events: none;
    stroke-dasharray: ${dash};
  `;
  svgEl.appendChild(tempLineEl);
  return tempLineEl;
}

export function removeTempLine() {
  if (tempLineEl) {
    tempLineEl.remove();
    tempLineEl = null;
  }
}

/** Gentle cubic curve bottom → top */
function createConnectionPath(from, to) {
  const dy = Math.abs(to.y - from.y);
  const controlOffset = Math.max(40, dy * 0.45);
  return `M ${from.x} ${from.y} C ${from.x} ${from.y + controlOffset}, ${to.x} ${to.y - controlOffset}, ${to.x} ${to.y}`;
}

/** Side-to-side cubic (Flow ports and Attach/Link diamonds). */
function createSidePath(from, to) {
  const mx = (from.x + to.x) / 2;
  return `M ${from.x} ${from.y} C ${mx} ${from.y}, ${mx} ${to.y}, ${to.x} ${to.y}`;
}

function attachBezierPoint(from, to, t) {
  const mx = (from.x + to.x) / 2;
  const p0 = from;
  const p1 = { x: mx, y: from.y };
  const p2 = { x: mx, y: to.y };
  const p3 = to;
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y
  };
}

/** Point on the same cubic used for rendering (control points match createConnectionPath) */
function cubicBezierPoint(from, to, t) {
  const dy = Math.abs(to.y - from.y);
  const controlOffset = Math.max(40, dy * 0.45);
  const p0 = from;
  const p1 = { x: from.x, y: from.y + controlOffset };
  const p2 = { x: to.x, y: to.y - controlOffset };
  const p3 = to;
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y
  };
}
