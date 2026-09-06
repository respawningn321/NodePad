/**
 * Node View — thin composition entry for canvas nodes.
 *
 * Three deep modules compose behind this render entry:
 * - nodeShell — visual classes, frame, handles, collapse, Container well, geometry writeback
 * - structureChrome — on-node Structure selectors / Head panel (via documentStructure)
 * - fieldEditing — contenteditable plain text, Enter/Tab, Mod+Enter create-next
 *
 * Select vs edit:
 * - Single click / drag = select (content not editable)
 * - Double-click title or body = enter edit mode
 */

import { isHeadNode, isHiddenOnCanvas } from '../model/node.js';
import { occupiedPathPorts, isFlowPort } from '../model/edge.js';
import { orderNodesForAssembly, assemblyIndexFor } from '../model/assembler.js';
import { ensureHierarchyFields } from '../model/hierarchy.js';
import { isContextLayerNode } from '../model/layers.js';
import { titlePlaceholder } from '../model/documentStructure.js';
import {
  getNodeVisualClasses,
  isIdSelected,
  applyNodeFrameStyles,
  buildContainerWell,
  appendNodeHandles,
  buildNodeHeaderShell,
  writebackNodeGeometry,
  sortNodesForPaint,
  getReachableNodes,
  shouldEmitAttachHandle
} from './nodeShell.js';
import {
  buildStructureControlsRow,
  buildHeadStructurePanel
} from './structureChrome.js';
import {
  getEditablePlainText,
  applyFieldEditable,
  placeCaretAtEnd,
  getCaretOffset,
  setCaretOffset
} from './fieldEditing.js';

// Re-export pure shell helpers callers/tests already import from nodeView
export { getNodeVisualClasses, getEditablePlainText };

let wrapperEl = null;
let callbacks = {};
let lastDvFocusId = null;

/** Bind the canvas wrapper and interaction callbacks once */
export function initNodeView(wrapper, cbs = {}) {
  wrapperEl = wrapper;
  callbacks = cbs;
}

function cb(name, ...args) {
  if (typeof callbacks[name] === 'function') callbacks[name](...args);
}

/** Actions bag shared by structure chrome (document / Dual-path writes). */
function structureActions() {
  return {
    onDocumentType: (id, v) => cb('onDocumentType', id, v),
    onCodeSpacing: (id, v) => cb('onCodeSpacing', id, v),
    onPlainIndentHelp: (id, v) => cb('onPlainIndentHelp', id, v),
    onJsonLayout: (id, v) => cb('onJsonLayout', id, v),
    onIndentSize: (id, v) => cb('onIndentSize', id, v),
    onCodeLanguage: (id, v) => cb('onCodeLanguage', id, v),
    onJsonStructure: (id, v) => cb('onJsonStructure', id, v),
    onYamlStructure: (id, v) => cb('onYamlStructure', id, v),
    onTitleType: (id, v) => cb('onTitleType', id, v),
    onContentType: (id, v) => cb('onContentType', id, v),
    onContainerType: (id, v) => cb('onContainerType', id, v),
    onPlainEmitHeading: (id, v) => cb('onPlainEmitHeading', id, v)
  };
}

/** Actions bag for field editing chords. */
function fieldActions() {
  return {
    onCreateNext: (nodeId) => cb('onCreateNextConnected', nodeId),
    onStopEdit: () => cb('onStopEdit')
  };
}

/** Build DOM for a single node. selectedIds: string | string[] | Set | null */
export function createNodeElement(
  project,
  node,
  selectedIds,
  reachable,
  editingId,
  extraFlags = {}
) {
  ensureHierarchyFields(node);
  const head = isHeadNode(project, node);
  const isActiveHead = project.activeHeadId === node.id;
  const isContainer = !!node.isContainer;
  const isPlan = isContextLayerNode(node);
  const isEditing = editingId === node.id;
  const isCollapsed = node.collapsed;
  const flags = {
    head,
    isActiveHead,
    isContainer,
    isCollapsed,
    isPlan,
    project,
    showAttach: shouldEmitAttachHandle(project, node),
    connectedFlowPorts: new Set(
      [...occupiedPathPorts(project, node.id)].filter(p => isFlowPort(p))
    ),
    assemblyIndex: extraFlags.assemblyIndex
  };
  const hasChildren =
    isContainer && Array.isArray(node.children) && node.children.length > 0;

  const container = document.createElement('div');
  container.className = 'node-wrapper';
  container.dataset.nodeId = node.id;

  const nodeEl = document.createElement('div');
  nodeEl.className = 'node';
  for (const cls of getNodeVisualClasses(
    project,
    node,
    selectedIds,
    reachable,
    editingId,
    extraFlags.dvFocusId
  )) {
    nodeEl.classList.add(cls);
  }

  applyNodeFrameStyles(nodeEl, node, flags);

  // ── Header (shell chrome + title field for non-Head) ──
  const header = buildNodeHeaderShell(project, node, flags, {
    onHeadSettings: (id, e) => cb('onHeadSettings', id, e),
    onToggleCollapse: (id) => cb('onToggleCollapse', id),
    onPendingReview: (id, e) => cb('onPendingReview', id, e)
  });

  if (!head) {
    const titleEl = document.createElement('div');
    titleEl.className = 'node-title';
    titleEl.spellcheck = false;
    titleEl.textContent = node.title || '';
    titleEl.dataset.placeholder = titlePlaceholder(project, node);
    applyFieldEditable(
      titleEl,
      isEditing,
      () => cb('onTitleChange', node.id, getEditablePlainText(titleEl)),
      fieldActions()
    );
    titleEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      cb('onStartEdit', node.id, 'title');
    });
    // Insert title before collapse button (collapse is last child of shell header)
    header.insertBefore(titleEl, header.querySelector('.collapse-btn'));
  }

  // Selection / drag handled by pointer.js on the canvas (supports Ctrl multi-select).
  // Do not select here — a header-level select would race and break additive selection.

  nodeEl.appendChild(header);

  // ── Per-document-type structure controls (document nodes only) ──
  if (!head && !isPlan && !isCollapsed) {
    const structureRow = buildStructureControlsRow(
      project,
      node,
      structureActions()
    );
    if (structureRow) nodeEl.appendChild(structureRow);
  }

  // ── Title under header for Head (always visible, including collapsed) ──
  if (head) {
    const titleBody = document.createElement('div');
    titleBody.className = 'node-body-title head-title-edit';
    if (isCollapsed) titleBody.classList.add('head-title-collapsed');
    titleBody.spellcheck = false;
    titleBody.textContent = node.title || '';
    titleBody.dataset.placeholder = titlePlaceholder(project, node);
    applyFieldEditable(
      titleBody,
      isEditing && !isCollapsed,
      () => cb('onTitleChange', node.id, getEditablePlainText(titleBody)),
      fieldActions()
    );
    if (!isCollapsed) {
      titleBody.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        cb('onStartEdit', node.id, 'title');
      });
    }
    nodeEl.appendChild(titleBody);

    // Inline document type + type-relevant settings (structure chrome)
    if (!isCollapsed) {
      nodeEl.appendChild(
        buildHeadStructurePanel(project, node, structureActions())
      );
    }
  }

  // ── Body / content band ──
  // Heads still show body in the canvas for identity/notes, but assembler never includes it.
  // Containers: content band is a dedicated top section; children live in a well below.
  if (!isCollapsed) {
    if (isContainer) {
      const contentBand = document.createElement('div');
      contentBand.className = 'container-content-band';

      const body = document.createElement('pre');
      body.className = 'node-body container-body';
      body.spellcheck = false;
      body.textContent = node.content || '';
      applyFieldEditable(
        body,
        isEditing,
        () => cb('onContentChange', node.id, getEditablePlainText(body)),
        fieldActions()
      );
      body.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        cb('onStartEdit', node.id, 'body');
      });
      if (!isEditing) {
        body.title = 'Double-click to edit container content';
      }
      contentBand.appendChild(body);
      nodeEl.appendChild(contentBand);

      nodeEl.appendChild(buildContainerWell(node, head, hasChildren));
    } else {
      const body = document.createElement('pre');
      body.className = 'node-body';
      body.spellcheck = false;
      body.textContent = node.content || '';
      applyFieldEditable(
        body,
        isEditing,
        () => cb('onContentChange', node.id, getEditablePlainText(body)),
        fieldActions()
      );
      body.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        cb('onStartEdit', node.id, 'body');
      });
      if (!isEditing) {
        body.title = 'Double-click to edit';
      }
      nodeEl.appendChild(body);
    }
  }

  appendNodeHandles(nodeEl, node, flags, (id, e) => cb('onResizeStart', id, e));

  nodeEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    cb('onNodeContext', node.id, e);
  });

  container.appendChild(nodeEl);
  return container;
}

/**
 * Full re-render of all nodes. editingField: 'title' | 'body'
 * @param {object} project
 * @param {string|string[]|Set|null} selectedIds
 * @param {string|null} [editingId]
 * @param {string} [editingField]
 * @param {Set<string>|null} [reachable] optional precomputed set (ticket 4.6)
 */
export function renderAllNodes(
  project,
  selectedIds,
  editingId = null,
  editingField = 'body',
  reachable = null,
  opts = {}
) {
  if (!wrapperEl) wrapperEl = document.querySelector('.canvas-wrapper');
  if (!wrapperEl) return;

  const active = document.activeElement;
  const activeNodeId = active?.closest?.('[data-node-id]')?.dataset?.nodeId;
  const editingClass = active?.classList?.contains('node-body')
    ? 'node-body'
    : active?.classList?.contains('node-title')
      ? 'node-title'
      : active?.classList?.contains('head-title-edit')
        ? 'head-title-edit'
        : null;
  let sel = null;
  if (editingId && activeNodeId === editingId && editingClass && active) {
    sel = {
      nodeId: activeNodeId,
      cls: editingClass,
      start: active.isContentEditable ? getCaretOffset(active) : null
    };
  }

  wrapperEl.querySelectorAll('.node-wrapper').forEach(el => el.remove());

  if (!reachable) reachable = getReachableNodes(project);
  const showIndex = opts.showAssemblyIndex === true;
  const assemblyOrder = showIndex
    ? orderNodesForAssembly(project, reachable)
    : null;

  // Precompute collapse + Context-layer hide set once per render
  const hiddenIds = new Set();
  for (const node of project.nodes) {
    if (isHiddenOnCanvas(project, node)) hiddenIds.add(node.id);
  }

  const sorted = sortNodesForPaint(project.nodes);

  for (const node of sorted) {
    // Hide children while any ancestor container is collapsed
    if (hiddenIds.has(node.id)) continue;
    const el = createNodeElement(project, node, selectedIds, reachable, editingId, {
      assemblyIndex: showIndex ? assemblyIndexFor(assemblyOrder, node.id) : null,
      dvFocusId: opts.dvFocusId || lastDvFocusId
    });
    if (el) wrapperEl.appendChild(el);
  }

  writebackNodeGeometry(wrapperEl, project, hiddenIds);

  if (sel) {
    const el = wrapperEl.querySelector(`[data-node-id="${sel.nodeId}"] .${sel.cls}`);
    if (el) {
      el.focus();
      if (sel.start != null) setCaretOffset(el, sel.start);
    }
  } else if (editingId) {
    // Fresh enter-edit: focus the field that was double-clicked
    const body = wrapperEl.querySelector(`[data-node-id="${editingId}"] .node-body`);
    const title =
      wrapperEl.querySelector(`[data-node-id="${editingId}"] .node-title`) ||
      wrapperEl.querySelector(`[data-node-id="${editingId}"] .head-title-edit`);
    const focusEl = editingField === 'title' ? (title || body) : (body || title);
    if (focusEl) {
      placeCaretAtEnd(focusEl);
    }
  }
}

/**
 * After in-place title/body/slot edits (no full node rebuild), measure
 * frames from the live DOM and refit Container wells so nested children
 * stay inside the border.
 *
 * @param {object} project
 */
export function syncCanvasFramesFromDom(project) {
  if (!wrapperEl || !project?.nodes) return;
  const hiddenIds = new Set();
  for (const node of project.nodes) {
    if (isHiddenOnCanvas(project, node)) hiddenIds.add(node.id);
  }
  writebackNodeGeometry(wrapperEl, project, hiddenIds);
}

/** Lightweight position update without full re-render */
export function updateNodePosition(nodeId, x, y) {
  if (!wrapperEl) return;
  const nodeEl = wrapperEl.querySelector(`[data-node-id="${nodeId}"] > .node`);
  if (nodeEl) {
    nodeEl.style.left = x + 'px';
    nodeEl.style.top = y + 'px';
  }
}

/** Update only the selected outline without rebuilding the DOM */
export function updateSelectionStyles(selectedIds) {
  if (!wrapperEl) return;
  wrapperEl.querySelectorAll('.node').forEach((nodeEl) => {
    const id = nodeEl.parentElement?.dataset?.nodeId;
    nodeEl.classList.toggle('selected', isIdSelected(selectedIds, id));
  });
}

/** Highlight the canvas node that Document View is focused on. */
export function updateDocumentViewFocus(nodeId) {
  lastDvFocusId = nodeId || null;
  if (!wrapperEl) return;
  wrapperEl.querySelectorAll('.node').forEach(nodeEl => {
    const id = nodeEl.parentElement?.dataset?.nodeId;
    nodeEl.classList.toggle('dv-focus', !!lastDvFocusId && id === lastDvFocusId);
  });
}
