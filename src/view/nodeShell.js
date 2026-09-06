/**
 * Node shell — visual classes, frame layout, handles, collapse, Container well.
 *
 * Structure chrome and field editing are separate modules; this one owns the
 * canvas chrome that frames them (classes, header chrome, well metrics,
 * resize/connection handles) and geometry writeback from measured DOM.
 */

import {
  getReachableNodes,
  isNodeInactiveStyle
} from '../model/assembler.js';
import { isHeadNode } from '../model/node.js';
import {
  isContextLayerNode,
  isDocumentLayerNode,
  isContextLayerVisible
} from '../model/layers.js';
import { ensureHierarchyFields, getNode } from '../model/hierarchy.js';
import {
  getWellHeightForFrame,
  clampContentBandHeight,
  fitContainerAndAncestors,
  CONTAINER_MIN_W,
  CONTAINER_MIN_H
} from '../model/containerGeometry.js';
import { getCollapsedHeight } from '../model/portGeometry.js';
import { canExposePathPort } from '../model/edge.js';
import { canExposeAttachPort } from '../model/contextEdges.js';

/**
 * @param {string|string[]|Set|null|undefined} selectedIds
 * @param {string} id
 */
export function isIdSelected(selectedIds, id) {
  if (!id || selectedIds == null) return false;
  if (typeof selectedIds === 'string') return selectedIds === id;
  if (selectedIds instanceof Set) return selectedIds.has(id);
  if (Array.isArray(selectedIds)) return selectedIds.includes(id);
  return false;
}

/**
 * Pure class matrix for node visual states (ticket 4.5 / Visual Design Spec §4).
 * Base class `node` is applied separately. Order is stable for tests.
 *
 * @param {object} project
 * @param {object} node
 * @param {string|string[]|Set|null} selectedIds
 * @param {Set<string>} reachable from getReachableNodes
 * @param {string|null} [editingId]
 * @param {string|null} [dvFocusId] Document View focused node
 * @returns {string[]}
 */
export function getNodeVisualClasses(
  project,
  node,
  selectedIds,
  reachable,
  editingId = null,
  dvFocusId = null
) {
  ensureHierarchyFields(node);
  const classes = [];
  const head = isHeadNode(project, node);
  const isActiveHead = project.activeHeadId === node.id;
  const isContainer = !!node.isContainer;
  const onActivePath = reachable.has(node.id);
  const isCollapsed = !!node.collapsed;
  const hasChildren =
    isContainer && Array.isArray(node.children) && node.children.length > 0;

  const isPlan = isContextLayerNode(node);

  if (head) classes.push('head');
  if (isActiveHead) classes.push('active-head');
  if (isPlan) classes.push('plan');
  if (isContainer) classes.push('container-node');
  if (isContainer && !head && !isPlan) classes.push('normal-container');
  if (isContainer && head) classes.push('head-container');
  if (isContainer && isPlan) classes.push('plan-container');

  // Active path from activeHeadId only (4.2). Non-active Heads never dim.
  // Plans are not document content — never dim as inactive path nodes.
  if (!isPlan) {
    if (onActivePath) classes.push('active');
    else if (isNodeInactiveStyle(node, reachable)) classes.push('inactive');
  }

  if (isIdSelected(selectedIds, node.id)) classes.push('selected');
  if (editingId === node.id) classes.push('editing');
  if (dvFocusId && dvFocusId === node.id) classes.push('dv-focus');
  if (node.pendingReview === true && !isPlan) classes.push('pending-review');

  if (isCollapsed) {
    if (head) classes.push('head-collapsed');
    if (isContainer) classes.push('container-collapsed');
  } else if (isContainer) {
    classes.push('container-expanded');
    if (hasChildren) classes.push('has-children');
  }

  return classes;
}

/**
 * Apply position / size styles for the node frame.
 *
 * @param {HTMLElement} nodeEl
 * @param {object} node
 * @param {{ head: boolean, isCollapsed: boolean, isContainer: boolean }} flags
 */
export function applyNodeFrameStyles(nodeEl, node, flags) {
  const { head, isCollapsed, isContainer } = flags;
  nodeEl.style.left = node.position.x + 'px';
  nodeEl.style.top = node.position.y + 'px';
  nodeEl.style.width = node.width + 'px';
  if (isCollapsed) {
    const ch = getCollapsedHeight(head);
    nodeEl.style.height = ch + 'px';
    nodeEl.style.overflow = 'hidden';
  } else if (isContainer) {
    // Expanded container: fixed frame with content band + transparent children well
    nodeEl.style.height = (node.height || 200) + 'px';
  }
}

/**
 * Build the Container children well (label strip + flexible region).
 * Well height metrics come from containerGeometry — not forked here.
 *
 * @param {object} node
 * @param {boolean} head
 * @param {boolean} hasChildren
 * @returns {HTMLElement}
 */
export function buildContainerWell(node, head, hasChildren) {
  const well = document.createElement('div');
  well.className = 'container-children-well';
  well.title = hasChildren
    ? 'Child nodes sit below the label (drag onto container to nest)'
    : 'Drop nodes here to nest them in this container';
  well.style.minHeight = getWellHeightForFrame(node, head) + 'px';
  well.style.flex = '1';

  const wellLabel = document.createElement('div');
  wellLabel.className = 'container-children-label';
  wellLabel.textContent = 'children';
  well.appendChild(wellLabel);

  return well;
}

/**
 * Put attach diamonds in the DOM while Plans are shown.
 * Nested-Plan eligibility comes from the Context-layer graph; this only
 * gates on Plans-layer visibility. Document diamonds stay visually hidden
 * until a Plan handle is dragged.
 */
export function shouldEmitAttachHandle(project, node) {
  if (!isContextLayerVisible(project)) return false;
  return canExposeAttachPort(project, node);
}

/**
 * Standing (visible) attach handle: Plans only.
 * Document nodes show diamonds only as drop targets (`targeting`).
 */
export function shouldShowAttachHandle(project, node, opts = {}) {
  if (!shouldEmitAttachHandle(project, node)) return false;
  if (isContextLayerNode(node)) return true;
  return opts.targeting === true;
}

/**
 * Whether a path handle should exist on this node.
 * Asks Document path (File seal, Head-has-no-top, Flow-only-on-Groups).
 */
export function shouldEmitPathHandle(project, node, handleType) {
  return canExposePathPort(project, node, handleType);
}

/**
 * Whether a Flow port should be visibly shown (Plan-port behavior).
 * Connected, targeting (drag), or always-show. Files never show Flow ports.
 */
export function shouldShowFlowHandle(project, node, handleType, opts = {}) {
  if (!canExposePathPort(project, node, handleType)) return false;
  if (handleType !== 'left' && handleType !== 'right') return false;
  return !!(opts.alwaysShow || opts.connected || opts.targeting);
}

export function appendNodeHandles(nodeEl, node, flags, onResizeStart) {
  const { isCollapsed, isPlan, showAttach, connectedFlowPorts, project } = flags;
  const connected = connectedFlowPorts instanceof Set ? connectedFlowPorts : new Set();

  if (canExposePathPort(project, node, 'top')) {
    const topHandle = document.createElement('div');
    topHandle.className = 'handle top-handle';
    topHandle.dataset.nodeId = node.id;
    topHandle.dataset.handleType = 'top';
    topHandle.title = 'Connect here (target)';
    nodeEl.appendChild(topHandle);
  }
  if (canExposePathPort(project, node, 'bottom')) {
    const bottomHandle = document.createElement('div');
    bottomHandle.className = 'handle bottom-handle';
    bottomHandle.dataset.nodeId = node.id;
    bottomHandle.dataset.handleType = 'bottom';
    bottomHandle.title = 'Drag to connect (source)';
    nodeEl.appendChild(bottomHandle);
  }

  for (const side of ['left', 'right']) {
    if (!canExposePathPort(project, node, side)) continue;
    const flowHandle = document.createElement('div');
    const connectedHere = connected.has(side);
    flowHandle.className = `handle flow-handle flow-handle-${side}${
      connectedHere ? ' is-connected' : ''
    }`;
    flowHandle.dataset.nodeId = node.id;
    flowHandle.dataset.handleType = side;
    flowHandle.title =
      side === 'right'
        ? 'Drag to Flow right (horizontal document path)'
        : 'Drag to Flow left (horizontal document path)';
    nodeEl.appendChild(flowHandle);
  }

  if (showAttach) {
    for (const side of ['left', 'right']) {
      const attachHandle = document.createElement('div');
      attachHandle.className = `handle attach-handle attach-handle-${side}`;
      attachHandle.dataset.nodeId = node.id;
      attachHandle.dataset.handleType = 'attach';
      attachHandle.dataset.attachSide = side;
      attachHandle.title = isPlan
        ? 'Drag to attach to a document node or link another Plan'
        : 'Attach a Plan here';
      nodeEl.appendChild(attachHandle);
    }
  }

  if (typeof flags.assemblyIndex === 'number') {
    const chip = document.createElement('div');
    chip.className = 'assembly-index';
    chip.textContent = String(flags.assemblyIndex);
    chip.title = `Assembly order ${flags.assemblyIndex}`;
    nodeEl.appendChild(chip);
  }

  // Resize grip (bottom-right) — skip when collapsed
  if (!isCollapsed) {
    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'node-resize-handle';
    resizeHandle.dataset.nodeId = node.id;
    resizeHandle.title = 'Drag to resize';
    resizeHandle.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (typeof onResizeStart === 'function') onResizeStart(node.id, e);
    });
    nodeEl.appendChild(resizeHandle);
  }
}

/**
 * Build the node header (Head badge/gear or normal title slot owner is caller).
 * Returns the header element with badge/gear/collapse when Head; for non-Head
 * only the shell chrome (collapse). Callers attach title field editing.
 *
 * @param {object} project
 * @param {object} node
 * @param {{
 *   head: boolean,
 *   isActiveHead: boolean,
 *   isContainer: boolean,
 *   isCollapsed: boolean,
 *   isPlan?: boolean
 * }} flags
 * @param {{
 *   onHeadSettings?: (nodeId: string, e: MouseEvent) => void,
 *   onToggleCollapse?: (nodeId: string) => void,
 *   onPendingReview?: (nodeId: string, e: MouseEvent) => void
 * }} [actions]
 * @returns {HTMLElement}
 */
export function buildNodeHeaderShell(project, node, flags, actions = {}) {
  const { head, isActiveHead, isContainer, isCollapsed, isPlan } = flags;

  const header = document.createElement('div');
  header.className = 'node-header';
  if (head) header.classList.add('head-header');
  if (isPlan) header.classList.add('plan-header');
  if (isContainer && !head) header.classList.add('container-header');

  if (isPlan) {
    const badge = document.createElement('span');
    badge.className = 'plan-badge';
    badge.textContent = 'PLAN';
    badge.title = 'Plan (notes — never included in Document View)';
    header.appendChild(badge);
  } else if (head) {
    const badge = document.createElement('span');
    badge.className = 'head-badge';
    // Collapsed Head-container → "File Head" for easy identification (2.2)
    if (isContainer && isCollapsed) {
      badge.textContent = 'FILE HEAD';
      badge.classList.add('file-head-badge');
      badge.title = isActiveHead
        ? 'Active File Head (collapsed Head container)'
        : 'File Head (collapsed Head container — not active)';
    } else {
      badge.textContent = 'HEAD';
      badge.title = isActiveHead
        ? 'Active Head (assembly root)'
        : 'Head (not active — right-click Set as active)';
    }
    header.appendChild(badge);
  }

  if (node.pendingReview === true && !isPlan) {
    const reviewBadge = document.createElement('span');
    reviewBadge.className = 'pending-review-badge';
    reviewBadge.textContent = '●';
    reviewBadge.title = 'Pending review — open Package View';
    reviewBadge.addEventListener('mousedown', e => e.stopPropagation());
    reviewBadge.addEventListener('click', e => {
      e.stopPropagation();
      if (typeof actions.onPendingReview === 'function') {
        actions.onPendingReview(node.id, e);
      }
    });
    header.appendChild(reviewBadge);
  }

  if (head) {
    // Settings gear: Head assembly settings (type-filtered; 3.5). Primary
    // structure lives on-node / in Head chrome when expanded.
    const gear = document.createElement('button');
    gear.type = 'button';
    gear.className = 'node-settings-btn';
    gear.title =
      'Head assembly settings for this document type (structure is on-node)';
    gear.textContent = '⚙';
    gear.addEventListener('mousedown', (e) => e.stopPropagation());
    gear.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof actions.onHeadSettings === 'function') {
        actions.onHeadSettings(node.id, e);
      }
    });
    header.appendChild(gear);
  }

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'collapse-btn';
  collapseBtn.textContent = isCollapsed ? '▶' : '▼';
  collapseBtn.title = isCollapsed ? 'Expand' : 'Collapse';
  collapseBtn.addEventListener('mousedown', (e) => e.stopPropagation());
  collapseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof actions.onToggleCollapse === 'function') {
      actions.onToggleCollapse(node.id);
    }
  });
  header.appendChild(collapseBtn);

  return header;
}

/**
 * Paint fitted Container frames (and well min-height) from the model.
 * Used after writeback refits wells so the current DOM matches without
 * a second full rebuild.
 *
 * @param {HTMLElement} wrapperEl
 * @param {object} project
 * @param {string[]} seedIds nodes whose ancestor Containers should sync
 */
export function paintFittedContainers(wrapperEl, project, seedIds) {
  if (!wrapperEl || !project?.nodes) return;
  const seen = new Set();
  for (const id of seedIds || []) {
    let cur = getNode(project, id);
    const guard = new Set();
    while (cur) {
      if (guard.has(cur.id)) break;
      guard.add(cur.id);
      if (cur.isContainer && !seen.has(cur.id)) {
        seen.add(cur.id);
        const nodeEl = wrapperEl.querySelector(
          `[data-node-id="${cur.id}"] > .node`
        );
        if (nodeEl && !cur.collapsed) {
          const head = isHeadNode(project, cur);
          nodeEl.style.width = (cur.width || CONTAINER_MIN_W) + 'px';
          nodeEl.style.height = (cur.height || CONTAINER_MIN_H) + 'px';
          const well = nodeEl.querySelector('.container-children-well');
          if (well) {
            well.style.minHeight = getWellHeightForFrame(cur, head) + 'px';
          }
        }
      }
      cur = cur.parentId ? getNode(project, cur.parentId) : null;
    }
  }
}

/**
 * Geometry writeback from measured DOM after a full node re-render.
 * Owns content-band height for Containers and free-node auto height.
 * Collapsed nodes get collapsed height; expanded Containers keep fitted height
 * until a nested child's measured frame (or the Container's content band)
 * changes, then wells refit so children stay inside the border.
 *
 * @param {HTMLElement} wrapperEl
 * @param {object} project
 * @param {Set<string>} hiddenIds
 */
export function writebackNodeGeometry(wrapperEl, project, hiddenIds) {
  if (!wrapperEl || !project?.nodes) return;

  const changedIds = [];
  for (const node of project.nodes) {
    if (hiddenIds.has(node.id)) continue;
    const head = isHeadNode(project, node);
    if (node.collapsed) {
      const next = getCollapsedHeight(head);
      if (node.height !== next) {
        node.height = next;
        changedIds.push(node.id);
      }
      continue;
    }
    // Expanded containers: measure content band; frame comes from fit.
    if (node.isContainer) {
      const bandEl = wrapperEl.querySelector(
        `[data-node-id="${node.id}"] .container-content-band`
      );
      if (bandEl) {
        const h = bandEl.offsetHeight;
        if (h > 0) {
          const next = clampContentBandHeight(h);
          if (node.contentBandHeight !== next) {
            node.contentBandHeight = next;
            changedIds.push(node.id);
          }
        }
      }
      continue;
    }
    const nodeEl = wrapperEl.querySelector(`[data-node-id="${node.id}"] > .node`);
    if (nodeEl) {
      let changed = false;
      const nextH = nodeEl.offsetHeight || node.height;
      if (nextH && nextH !== node.height) {
        node.height = nextH;
        changed = true;
      }
      const nextW = nodeEl.offsetWidth || node.width;
      if (nextW && nextW !== node.width) {
        node.width = nextW;
        changed = true;
      }
      if (changed) changedIds.push(node.id);
    }
  }

  for (const id of changedIds) {
    fitContainerAndAncestors(project, id);
  }
  if (changedIds.length) {
    paintFittedContainers(wrapperEl, project, changedIds);
  }
}

/**
 * Sort nodes for paint order: deeper nesting later; containers before free
 * nodes at the same depth so children sit above the frame.
 *
 * @param {object[]} nodes
 * @returns {object[]}
 */
export function sortNodesForPaint(nodes) {
  const nodeById = new Map(nodes.map(n => [n.id, n]));
  const depthCache = new Map();
  function nestDepth(node) {
    if (depthCache.has(node.id)) return depthCache.get(node.id);
    let d = 0;
    let cur = node;
    const guard = new Set();
    while (cur && cur.parentId) {
      if (guard.has(cur.id)) break;
      guard.add(cur.id);
      d += 1;
      cur = nodeById.get(cur.parentId);
    }
    depthCache.set(node.id, d);
    return d;
  }

  return [...nodes].sort((a, b) => {
    const da = nestDepth(a);
    const db = nestDepth(b);
    if (da !== db) return da - db;
    const ac = a.isContainer ? 0 : 1;
    const bc = b.isContainer ? 0 : 1;
    if (ac !== bc) return ac - bc;
    // Document under Plans so the Context layer paints on top
    const al = isDocumentLayerNode(a) ? 0 : 1;
    const bl = isDocumentLayerNode(b) ? 0 : 1;
    return al - bl;
  });
}

export { getReachableNodes };
