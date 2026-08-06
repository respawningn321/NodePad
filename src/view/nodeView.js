/**
 * Node View — renders nodes as DOM elements
 *
 * Select vs edit:
 * - Single click / drag = select (content not editable)
 * - Double-click title or body = enter edit mode
 */

import {
  getReachableNodes,
  isNodeInactiveStyle
} from '../model/assembler.js';
import { isHeadNode } from '../model/node.js';
import {
  normalizeDocumentType,
  structureControlsForNode,
  headAssemblyControls,
  activeDocumentType
} from '../model/documentStructure.js';
import {
  isHiddenByCollapse,
  ensureHierarchyFields,
  getContentBandHeight,
  CONTAINER_CONTENT_MIN_H,
  CONTAINER_CONTENT_MAX_H,
  CONTAINER_WELL_MIN_H,
  CONTAINER_WELL_LABEL_H
} from '../model/hierarchy.js';
import { getCollapsedHeight } from '../utils.js';
import { classifyEditKeydown } from '../interaction/editKeys.js';

const DOC_TYPE_OPTIONS = [
  { value: 'plain', label: 'Plain Text' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'markdown', label: 'Markdown' }
];

let wrapperEl = null;
let callbacks = {};

/** Bind the canvas wrapper and interaction callbacks once */
export function initNodeView(wrapper, cbs = {}) {
  wrapperEl = wrapper;
  callbacks = cbs;
}

function cb(name, ...args) {
  if (typeof callbacks[name] === 'function') callbacks[name](...args);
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
 * @returns {string[]}
 */
export function getNodeVisualClasses(
  project,
  node,
  selectedIds,
  reachable,
  editingId = null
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

  if (head) classes.push('head');
  if (isActiveHead) classes.push('active-head');
  if (isContainer) classes.push('container-node');
  if (isContainer && !head) classes.push('normal-container');
  if (isContainer && head) classes.push('head-container');

  // Active path from activeHeadId only (4.2). Non-active Heads never dim.
  if (onActivePath) classes.push('active');
  else if (isNodeInactiveStyle(node, reachable)) classes.push('inactive');

  if (isIdSelected(selectedIds, node.id)) classes.push('selected');
  if (editingId === node.id) classes.push('editing');

  if (isCollapsed) {
    if (head) classes.push('head-collapsed');
    if (isContainer) classes.push('container-collapsed');
  } else if (isContainer) {
    classes.push('container-expanded');
    if (hasChildren) classes.push('has-children');
  }

  return classes;
}

/** Build DOM for a single node. selectedIds: string | string[] | Set | null */
export function createNodeElement(project, node, selectedIds, reachable, editingId) {
  ensureHierarchyFields(node);
  const head = isHeadNode(project, node);
  const isActiveHead = project.activeHeadId === node.id;
  const isContainer = !!node.isContainer;
  const isEditing = editingId === node.id;
  const isCollapsed = node.collapsed;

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
    editingId
  )) {
    nodeEl.classList.add(cls);
  }

  nodeEl.style.left = node.position.x + 'px';
  nodeEl.style.top = node.position.y + 'px';
  nodeEl.style.width = node.width + 'px';
  const hasChildren =
    isContainer && Array.isArray(node.children) && node.children.length > 0;
  if (isCollapsed) {
    const ch = getCollapsedHeight(head);
    nodeEl.style.height = ch + 'px';
    nodeEl.style.overflow = 'hidden';
  } else if (isContainer) {
    // Expanded container: fixed frame with content band + transparent children well
    nodeEl.style.height = (node.height || 200) + 'px';
  }

  // ── Header ──
  const header = document.createElement('div');
  header.className = 'node-header';
  if (head) header.classList.add('head-header');
  if (isContainer && !head) header.classList.add('container-header');

  if (head) {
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

    // Settings gear: residual Head settings (type-filtered; 3.5). Primary
    // structure lives on-node / in Head chrome when expanded.
    const gear = document.createElement('button');
    gear.type = 'button';
    gear.className = 'node-settings-btn';
    gear.title =
      'Residual Head settings for this document type (structure is on-node)';
    gear.textContent = '⚙';
    gear.addEventListener('mousedown', (e) => e.stopPropagation());
    gear.addEventListener('click', (e) => {
      e.stopPropagation();
      cb('onHeadSettings', node.id, e);
    });
    header.appendChild(gear);
  } else {
    const titleEl = document.createElement('div');
    titleEl.className = 'node-title';
    titleEl.spellcheck = false;
    titleEl.textContent = node.title || '';
    titleEl.dataset.placeholder = 'title';
    applyEditable(titleEl, isEditing, () => {
      cb('onTitleChange', node.id, getEditablePlainText(titleEl));
    });
    titleEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      cb('onStartEdit', node.id, 'title');
    });
    header.appendChild(titleEl);
  }

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'collapse-btn';
  collapseBtn.textContent = isCollapsed ? '▶' : '▼';
  collapseBtn.title = isCollapsed ? 'Expand' : 'Collapse';
  collapseBtn.addEventListener('mousedown', (e) => e.stopPropagation());
  collapseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    cb('onToggleCollapse', node.id);
  });
  header.appendChild(collapseBtn);

  // Selection / drag handled by pointer.js on the canvas (supports Ctrl multi-select).
  // Do not select here — a header-level select would race and break additive selection.

  nodeEl.appendChild(header);

  // ── Per-document-type structure controls (non-Head, expanded) ──
  // Descriptors from documentStructure — view only renders.
  if (!head && !isCollapsed) {
    const structureRow = buildStructureControlsRow(project, node);
    if (structureRow) nodeEl.appendChild(structureRow);
  }

  // ── Title under header for Head (always visible, including collapsed) ──
  if (head) {
    const titleBody = document.createElement('div');
    titleBody.className = 'node-body-title head-title-edit';
    if (isCollapsed) titleBody.classList.add('head-title-collapsed');
    titleBody.spellcheck = false;
    titleBody.textContent = node.title || '';
    titleBody.dataset.placeholder = 'title / note';
    // Editable only when expanded + editing (collapsed stays readable)
    applyEditable(titleBody, isEditing && !isCollapsed, () => {
      cb('onTitleChange', node.id, getEditablePlainText(titleBody));
    });
    if (!isCollapsed) {
      titleBody.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        cb('onStartEdit', node.id, 'title');
      });
    }
    nodeEl.appendChild(titleBody);

    // ── Inline document type + type-relevant settings (3.6) ──
    // Visible without opening the cog: title → structure → content
    if (!isCollapsed) {
      nodeEl.appendChild(buildHeadStructurePanel(project, node));
    }
  }

  // ── Body / content band ──
  // Heads still show body in the canvas for identity/notes, but assembler never includes it.
  // Containers: content band is a dedicated top section; children live in a well below
  // (separate absolute nodes on the canvas — never stacked on top of this content).
  if (!isCollapsed) {
    if (isContainer) {
      const contentBand = document.createElement('div');
      contentBand.className = 'container-content-band';

      const body = document.createElement('pre');
      body.className = 'node-body container-body';
      body.spellcheck = false;
      body.textContent = node.content || '';
      applyEditable(body, isEditing, () => {
        cb('onContentChange', node.id, getEditablePlainText(body));
      });
      body.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        cb('onStartEdit', node.id, 'body');
      });
      if (!isEditing) {
        body.title = 'Double-click to edit container content';
      }
      contentBand.appendChild(body);
      nodeEl.appendChild(contentBand);

      // Transparent well: label strip + content area. Label strip is reserved
      // in layout (children cannot cover it). pointer-events none so edges work.
      const well = document.createElement('div');
      well.className = 'container-children-well';
      well.title = hasChildren
        ? 'Child nodes sit below the label (drag onto container to nest)'
        : 'Drop nodes here to nest them in this container';
      const bandH = getContentBandHeight(node, head);
      const wellH = Math.max(
        CONTAINER_WELL_MIN_H + CONTAINER_WELL_LABEL_H,
        (node.height || 200) - bandH
      );
      well.style.minHeight = wellH + 'px';
      well.style.flex = '1';

      const wellLabel = document.createElement('div');
      wellLabel.className = 'container-children-label';
      wellLabel.textContent = 'children';
      well.appendChild(wellLabel);

      nodeEl.appendChild(well);
    } else {
      const body = document.createElement('pre');
      body.className = 'node-body';
      body.spellcheck = false;
      body.textContent = node.content || '';
      applyEditable(body, isEditing, () => {
        cb('onContentChange', node.id, getEditablePlainText(body));
      });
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

  // ── Handles ──
  // Heads have bottom handle only (source). No top handle (cannot be targets).
  if (!head) {
    const topHandle = document.createElement('div');
    topHandle.className = 'handle top-handle';
    topHandle.dataset.nodeId = node.id;
    topHandle.dataset.handleType = 'top';
    topHandle.title = 'Connect here (target)';
    nodeEl.appendChild(topHandle);
  }

  const bottomHandle = document.createElement('div');
  bottomHandle.className = 'handle bottom-handle';
  bottomHandle.dataset.nodeId = node.id;
  bottomHandle.dataset.handleType = 'bottom';
  bottomHandle.title = 'Drag to connect (source)';
  nodeEl.appendChild(bottomHandle);

  // Resize grip (bottom-right) — skip when collapsed
  if (!isCollapsed) {
    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'node-resize-handle';
    resizeHandle.dataset.nodeId = node.id;
    resizeHandle.title = 'Drag to resize';
    resizeHandle.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      cb('onResizeStart', node.id, e);
    });
    nodeEl.appendChild(resizeHandle);
  }

  nodeEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    cb('onNodeContext', node.id, e);
  });

  container.appendChild(nodeEl);
  return container;
}

/**
 * Head inline chrome: document type picker + Head assembly settings descriptors.
 * Structure controls (object/array, mapping/sequence, MD types) are on-node.
 */
function buildHeadStructurePanel(project, node) {
  const panel = document.createElement('div');
  panel.className = 'head-structure-panel';
  panel.dataset.nodeId = node.id;

  panel.addEventListener('mousedown', e => e.stopPropagation());
  panel.addEventListener('pointerdown', e => e.stopPropagation());
  panel.addEventListener('dblclick', e => e.stopPropagation());

  const docType = normalizeDocumentType(node.documentType);

  // Document type is Head identity (not an assembly setting descriptor)
  const typeRow = document.createElement('div');
  typeRow.className = 'head-structure-row';

  const typeLabel = document.createElement('label');
  typeLabel.className = 'head-structure-label';
  typeLabel.textContent = 'Type';

  const typeSelect = document.createElement('select');
  typeSelect.className = 'head-structure-select head-doc-type';
  typeSelect.title = 'Document type for Document View assembly';
  for (const opt of DOC_TYPE_OPTIONS) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    if (opt.value === docType) o.selected = true;
    typeSelect.appendChild(o);
  }
  typeSelect.addEventListener('change', e => {
    e.stopPropagation();
    cb('onDocumentType', node.id, typeSelect.value);
  });

  typeRow.appendChild(typeLabel);
  typeRow.appendChild(typeSelect);
  panel.appendChild(typeRow);

  const controls = headAssemblyControls(project, node);
  for (const control of controls) {
    if (control.kind === 'note') {
      const stub = document.createElement('div');
      stub.className = 'head-structure-stub';
      stub.textContent = control.label;
      if (control.title) stub.title = control.title;
      panel.appendChild(stub);
      continue;
    }

    if (control.kind === 'checkbox') {
      const row = document.createElement('div');
      row.className = 'head-structure-row head-structure-row-check';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'head-structure-check';
      check.id = `head-ctrl-${control.id}-${node.id}`;
      check.checked = control.value === true;
      if (control.title) check.title = control.title;
      check.addEventListener('change', e => {
        e.stopPropagation();
        dispatchHeadControl(node.id, control, check.checked);
      });
      const label = document.createElement('label');
      label.className = 'head-structure-check-label';
      label.htmlFor = check.id;
      label.textContent = control.label;
      if (control.title) label.title = control.title;
      row.appendChild(check);
      row.appendChild(label);
      panel.appendChild(row);
      continue;
    }

    if (control.kind === 'select') {
      const row = document.createElement('div');
      row.className = 'head-structure-row';
      const label = document.createElement('label');
      label.className = 'head-structure-label';
      label.textContent = control.label;
      const select = document.createElement('select');
      select.className = 'head-structure-select';
      if (control.title) select.title = control.title;
      if (control.disabled) select.disabled = true;
      const options = [...(control.options || [])];
      const current = String(control.value ?? '');
      if (current && !options.some(o => o.value === current)) {
        options.push({ value: current, label: `${current} spaces` });
      }
      for (const opt of options) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (opt.value === current) o.selected = true;
        select.appendChild(o);
      }
      select.addEventListener('change', e => {
        e.stopPropagation();
        dispatchHeadControl(node.id, control, select.value);
      });
      row.appendChild(label);
      row.appendChild(select);
      panel.appendChild(row);
    }
  }

  // Brief on-node structure hint for JSON/YAML (parity with prior stubs)
  if (docType === 'json') {
    const stub = document.createElement('div');
    stub.className = 'head-structure-stub';
    stub.textContent = 'Structure: Object/Array on each node';
    stub.title =
      'Per-node Object {} vs Array [] is always visible on the node (not only in this panel).';
    panel.appendChild(stub);
  } else if (docType === 'yaml') {
    const stub = document.createElement('div');
    stub.className = 'head-structure-stub';
    stub.textContent = 'Structure: Mapping/Sequence on each node';
    stub.title =
      'Per-node Mapping vs Sequence is always visible on the node (not only in this panel).';
    panel.appendChild(stub);
  }

  return panel;
}

/**
 * @param {string} nodeId
 * @param {{ action?: string }} control
 * @param {string|boolean} value
 */
function dispatchHeadControl(nodeId, control, value) {
  switch (control.action) {
    case 'codeSpacing':
      cb('onCodeSpacing', nodeId, value);
      break;
    case 'plainIndentHelp':
      cb('onPlainIndentHelp', nodeId, value);
      break;
    case 'jsonLayout':
      cb('onJsonLayout', nodeId, value);
      break;
    case 'indentSize':
      cb('onIndentSize', nodeId, Number(value));
      break;
    default:
      break;
  }
}

/**
 * On-node Structure controls from documentStructure descriptors.
 * @param {object} project
 * @param {object} node
 * @returns {HTMLElement|null}
 */
function buildStructureControlsRow(project, node) {
  const controls = structureControlsForNode(project, node);
  if (!controls.length) return null;

  const docType = activeDocumentType(project);
  const row = document.createElement('div');
  row.className =
    docType === 'markdown'
      ? 'node-md-type-row'
      : 'node-md-type-row node-struct-type-row';
  row.dataset.nodeId = node.id;
  if (docType === 'json' || docType === 'yaml') {
    row.dataset.structKind = docType;
  }

  row.addEventListener('mousedown', e => e.stopPropagation());
  row.addEventListener('pointerdown', e => e.stopPropagation());
  row.addEventListener('dblclick', e => e.stopPropagation());

  for (const control of controls) {
    if (control.kind !== 'select') continue;
    const select = document.createElement('select');
    select.className = 'node-md-type-select';
    if (control.title) select.title = control.title;
    select.setAttribute('aria-label', control.label || control.id);
    for (const opt of control.options || []) {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      if (opt.value === control.value) o.selected = true;
      select.appendChild(o);
    }
    select.addEventListener('change', e => {
      e.stopPropagation();
      dispatchNodeStructureControl(node.id, control, select.value);
    });
    row.appendChild(select);
  }

  return row.childNodes.length ? row : null;
}

/**
 * @param {string} nodeId
 * @param {{ action?: string }} control
 * @param {string} value
 */
function dispatchNodeStructureControl(nodeId, control, value) {
  switch (control.action) {
    case 'jsonStructure':
      cb('onJsonStructure', nodeId, value === 'array');
      break;
    case 'yamlStructure':
      cb('onYamlStructure', nodeId, value === 'sequence');
      break;
    case 'titleType':
      cb('onTitleType', nodeId, value);
      break;
    case 'contentType':
      cb('onContentType', nodeId, value);
      break;
    case 'containerType':
      cb('onContainerType', nodeId, value);
      break;
    default:
      break;
  }
}

function placeCaretAtEnd(el) {
  el.focus();
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * Normalize line endings to `\n`.
 * @param {string} s
 */
function normalizeNewlines(s) {
  return String(s).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Read plain text from a contenteditable field, preserving real line breaks.
 *
 * Prefer `textContent` when the field is pure text (our Enter path inserts a
 * real `\n` character). Do **not** use `innerText` — browsers often append a
 * trailing `\n` for block-ish hosts, which showed up as phantom empty list
 * rows in Document View until the user typed again.
 *
 * When paste/legacy content has `<br>` / line `<div>`s, convert those to `\n`
 * via a clone so multi-line list bodies still split correctly.
 *
 * @param {HTMLElement|null|undefined} el
 * @returns {string}
 */
export function getEditablePlainText(el) {
  if (!el) return '';

  // Normal typing path: only text nodes (newlines are real `\n` chars).
  if (!el.querySelector?.('br, div, p, li')) {
    return normalizeNewlines(el.textContent || '');
  }

  // Structural breaks (paste / older sessions) → plain text with `\n`
  try {
    const clone = el.cloneNode(true);
    for (const br of clone.querySelectorAll('br')) {
      br.replaceWith(document.createTextNode('\n'));
    }
    // Contenteditable line boxes: ensure a newline *between* blocks, not after
    // the last one (avoids a trailing empty list item).
    const blocks = clone.querySelectorAll('div, p, li');
    for (const block of blocks) {
      if (block.nextSibling) {
        block.after(document.createTextNode('\n'));
      }
    }
    return normalizeNewlines(clone.textContent || '');
  } catch {
    return normalizeNewlines(el.textContent || '');
  }
}

/**
 * Insert a real newline character at the caret (not a `<br>`).
 * Keeps model text, `<pre>` display, and list-line splitting aligned.
 * @param {HTMLElement} el
 */
function insertPlainNewline(el) {
  el.focus();
  // insertText updates undo stack + selection in Chromium
  if (typeof document.execCommand === 'function') {
    const ok = document.execCommand('insertText', false, '\n');
    if (ok) return;
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) {
    el.appendChild(document.createTextNode('\n'));
    return;
  }
  const range = sel.getRangeAt(0);
  range.deleteContents();
  const textNode = document.createTextNode('\n');
  range.insertNode(textNode);
  range.setStartAfter(textNode);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

function isEnterKey(e) {
  return (
    e.key === 'Enter' ||
    e.code === 'Enter' ||
    e.code === 'NumpadEnter' ||
    e.keyCode === 13 ||
    e.which === 13
  );
}

function applyEditable(el, isEditing, onInput) {
  if (isEditing) {
    el.contentEditable = 'true';
    el.classList.add('editable');
    el.addEventListener('input', onInput);
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('keydown', (e) => {
      // Keep canvas shortcuts (Delete, etc.) from firing while typing.
      // Document listeners never see these events — field-local chords only.
      e.stopPropagation();

      const action = classifyEditKeydown(e);
      if (action.type === 'create-next') {
        if (action.preventDefault) e.preventDefault();
        const nodeId = el.closest('[data-node-id]')?.dataset?.nodeId;
        if (nodeId) cb('onCreateNextConnected', nodeId);
        return;
      }
      if (action.type === 'stop-edit') {
        if (action.preventDefault) e.preventDefault();
        cb('onStopEdit');
        return;
      }

      // Body Enter → real `\n` (not `<br>`). Required for list contentTypes:
      // Document View splits body by newline into bullet/numbered items.
      const isBody = el.classList.contains('node-body');
      if (
        isBody &&
        isEnterKey(e) &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        insertPlainNewline(el);
        onInput();
        return;
      }

      // Tab: title/note → body content; Shift+Tab: body → title/note
      if (e.key === 'Tab') {
        const nodeEl = el.closest('.node');
        if (!nodeEl) return;

        const isTitle =
          el.classList.contains('node-title') ||
          el.classList.contains('head-title-edit');

        if (!e.shiftKey && isTitle) {
          e.preventDefault();
          const body = nodeEl.querySelector('.node-body.editable');
          if (body) placeCaretAtEnd(body);
          return;
        }

        if (e.shiftKey && isBody) {
          e.preventDefault();
          const title =
            nodeEl.querySelector('.node-title.editable') ||
            nodeEl.querySelector('.head-title-edit.editable');
          if (title) placeCaretAtEnd(title);
          return;
        }

        // Tab in body (no shift): stay in body / allow default blocked so focus doesn't leave node
        if (!e.shiftKey && isBody) {
          e.preventDefault();
        }
      }
    });
  } else {
    el.contentEditable = 'false';
    el.classList.remove('editable');
    // Select/drag friendly cursor
    el.style.cursor = 'default';
    el.style.userSelect = 'none';
  }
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
  reachable = null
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

  let hint = wrapperEl.parentElement?.querySelector('.canvas-empty-hint');
  if (project.nodes.length === 0) {
    if (!hint && wrapperEl.parentElement) {
      hint = document.createElement('div');
      hint.className = 'canvas-empty-hint';
      hint.innerHTML =
        '<h2>NodePad</h2><p>Double-click or right-click to create a node<br><span style="font-size:13px">Drag empty = pan · Shift+drag = marquee · Ctrl+click = multi-select · Drag handle + Shift-release empty = create &amp; connect · Double-click a node to edit</span></p>';
      wrapperEl.parentElement.appendChild(hint);
    }
    if (hint) hint.style.display = '';
  } else if (hint) {
    hint.style.display = 'none';
  }

  // Parent map + nest depths once (avoid O(n²) find walks) — ticket 4.6
  const nodeById = new Map(project.nodes.map(n => [n.id, n]));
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

  // Precompute collapsed-ancestor hide set once per render
  const hiddenIds = new Set();
  for (const node of project.nodes) {
    if (isHiddenByCollapse(project, node.id)) hiddenIds.add(node.id);
  }

  // Draw deeper nesting later (on top). Containers under free nodes of same
  // depth still paint first so children sit above the frame.
  const sorted = [...project.nodes].sort((a, b) => {
    const da = nestDepth(a);
    const db = nestDepth(b);
    if (da !== db) return da - db;
    const ac = a.isContainer ? 0 : 1;
    const bc = b.isContainer ? 0 : 1;
    return ac - bc;
  });

  for (const node of sorted) {
    // Hide children while any ancestor container is collapsed
    if (hiddenIds.has(node.id)) continue;
    const el = createNodeElement(project, node, selectedIds, reachable, editingId);
    if (el) wrapperEl.appendChild(el);
  }

  for (const node of project.nodes) {
    if (hiddenIds.has(node.id)) continue;
    const head = isHeadNode(project, node);
    if (node.collapsed) {
      node.height = getCollapsedHeight(head);
      continue;
    }
    // Expanded containers keep fitted height from hierarchy (don't shrink to content)
    if (node.isContainer) {
      // Measure content band so layout math matches rendered chrome
      const bandEl = wrapperEl.querySelector(
        `[data-node-id="${node.id}"] .container-content-band`
      );
      if (bandEl) {
        const h = bandEl.offsetHeight;
        if (h > 0) {
          node.contentBandHeight = Math.min(
            CONTAINER_CONTENT_MAX_H,
            Math.max(CONTAINER_CONTENT_MIN_H, h)
          );
        }
      }
      continue;
    }
    const nodeEl = wrapperEl.querySelector(`[data-node-id="${node.id}"] > .node`);
    if (nodeEl) {
      node.height = nodeEl.offsetHeight || node.height;
    }
  }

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

function isIdSelected(selectedIds, id) {
  if (!id || selectedIds == null) return false;
  if (typeof selectedIds === 'string') return selectedIds === id;
  if (selectedIds instanceof Set) return selectedIds.has(id);
  if (Array.isArray(selectedIds)) return selectedIds.includes(id);
  return false;
}

function getCaretOffset(el) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return 0;
  const range = sel.getRangeAt(0);
  const pre = range.cloneRange();
  pre.selectNodeContents(el);
  pre.setEnd(range.endContainer, range.endOffset);
  return pre.toString().length;
}

function setCaretOffset(el, offset) {
  const sel = window.getSelection();
  if (!sel) return;
  let remaining = offset;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (node.length >= remaining) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    remaining -= node.length;
  }
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}
