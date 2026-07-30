/**
 * Connection Layer — SVG connections + routing
 */

import { getReachableNodes } from '../model/assembler.js';
import { getBottomHandle, getTopHandle } from '../utils.js';

const COLORS = {
  cyan: '#7DCFFF',
  white: '#C0CAF5'
};

let svgEl;
let tempLineEl = null;
let onEdgeClick = null;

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

/** Render all edges */
export function renderEdges(project) {
  if (!svgEl) return;
  svgEl.innerHTML = '';

  const reachable = getReachableNodes(project);
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));

  for (const edge of project.edges) {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);
    if (!sourceNode || !targetNode) continue;

    const from = getBottomHandle(sourceNode, project.headId === sourceNode.id);
    const to = getTopHandle(targetNode);
    const isActive = reachable.has(edge.source) && reachable.has(edge.target);
    const d = createConnectionPath(from, to);

    const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    pathEl.setAttribute('d', d);
    pathEl.setAttribute('class', `edge ${isActive ? 'active' : 'inactive'}`);
    pathEl.dataset.edgeId = edge.id;

    if (isActive) {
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

    pathEl.style.pointerEvents = 'stroke';
    pathEl.style.cursor = 'pointer';

    pathEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onEdgeClick) onEdgeClick(edge.id);
      else if (window._onEdgeClick) window._onEdgeClick(edge.id);
    });

    // Hit-friendly invisible wider stroke
    const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    hit.setAttribute('d', d);
    hit.style.fill = 'none';
    hit.style.stroke = 'transparent';
    hit.style.strokeWidth = '12px';
    hit.style.pointerEvents = 'stroke';
    hit.style.cursor = 'pointer';
    hit.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onEdgeClick) onEdgeClick(edge.id);
      else if (window._onEdgeClick) window._onEdgeClick(edge.id);
    });

    svgEl.appendChild(hit);
    svgEl.appendChild(pathEl);
  }
}

/** Temporary connection line while dragging */
export function createTempLine(startX, startY, endX, endY) {
  if (!svgEl) return null;

  const d = createConnectionPath({ x: startX, y: startY }, { x: endX, y: endY });

  if (tempLineEl) {
    tempLineEl.setAttribute('d', d);
    return tempLineEl;
  }

  tempLineEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  tempLineEl.setAttribute('d', d);
  tempLineEl.style.cssText = `
    stroke: ${COLORS.cyan};
    stroke-width: 2px;
    fill: none;
    opacity: 0.75;
    pointer-events: none;
    stroke-dasharray: 4,4;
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
