/**
 * Structure chrome — on-node Structure selectors and Head structure panel.
 *
 * Driven entirely by Dual-path document structure descriptors
 * (`structureControlsForNode`, `headAssemblyControls`). No parallel
 * per-format structure model lives here — the view only renders controls
 * and dispatches write actions through the injected callback bag.
 */

import {
  DOCUMENT_TYPES,
  normalizeDocumentType,
  structureControlsForNode,
  headAssemblyControls,
  activeDocumentType
} from '../model/documentStructure.js';

/** Display labels for Head document type picker (values from documentStructure). */
const DOC_TYPE_LABELS = {
  plain: 'Plain Text',
  json: 'JSON',
  yaml: 'YAML',
  markdown: 'Markdown',
  code: 'Code'
};

const DOC_TYPE_OPTIONS = DOCUMENT_TYPES.map(value => ({
  value,
  label: DOC_TYPE_LABELS[value] || value
}));

/**
 * Callback bag for structure / Head assembly writes (wired by nodeView / main).
 * @typedef {object} StructureChromeActions
 * @property {(nodeId: string, type: string) => void} [onDocumentType]
 * @property {(nodeId: string, value: string) => void} [onCodeSpacing]
 * @property {(nodeId: string, value: boolean) => void} [onPlainIndentHelp]
 * @property {(nodeId: string, value: string) => void} [onJsonLayout]
 * @property {(nodeId: string, value: number) => void} [onIndentSize]
 * @property {(nodeId: string, value: string) => void} [onCodeLanguage]
 * @property {(nodeId: string, isArray: boolean) => void} [onJsonStructure]
 * @property {(nodeId: string, isSequence: boolean) => void} [onYamlStructure]
 * @property {(nodeId: string, value: string) => void} [onTitleType]
 * @property {(nodeId: string, value: string) => void} [onContentType]
 * @property {(nodeId: string, value: string) => void} [onContainerType]
 * @property {(nodeId: string, emitHeading: boolean) => void} [onPlainEmitHeading]
 */

/**
 * @param {string} nodeId
 * @param {{ action?: string }} control
 * @param {string|boolean} value
 * @param {StructureChromeActions} actions
 */
function dispatchHeadControl(nodeId, control, value, actions) {
  switch (control.action) {
    case 'codeSpacing':
      if (typeof actions.onCodeSpacing === 'function') {
        actions.onCodeSpacing(nodeId, value);
      }
      break;
    case 'plainIndentHelp':
      if (typeof actions.onPlainIndentHelp === 'function') {
        actions.onPlainIndentHelp(nodeId, value);
      }
      break;
    case 'jsonLayout':
      if (typeof actions.onJsonLayout === 'function') {
        actions.onJsonLayout(nodeId, value);
      }
      break;
    case 'indentSize':
      if (typeof actions.onIndentSize === 'function') {
        actions.onIndentSize(nodeId, Number(value));
      }
      break;
    case 'codeLanguage':
      if (typeof actions.onCodeLanguage === 'function') {
        actions.onCodeLanguage(nodeId, value);
      }
      break;
    default:
      break;
  }
}

/**
 * @param {string} nodeId
 * @param {{ action?: string }} control
 * @param {string} value
 * @param {StructureChromeActions} actions
 */
function dispatchNodeStructureControl(nodeId, control, value, actions) {
  switch (control.action) {
    case 'jsonStructure':
      if (typeof actions.onJsonStructure === 'function') {
        actions.onJsonStructure(nodeId, value === 'array');
      }
      break;
    case 'yamlStructure':
      if (typeof actions.onYamlStructure === 'function') {
        actions.onYamlStructure(nodeId, value === 'sequence');
      }
      break;
    case 'titleType':
      if (typeof actions.onTitleType === 'function') {
        actions.onTitleType(nodeId, value);
      }
      break;
    case 'contentType':
      if (typeof actions.onContentType === 'function') {
        actions.onContentType(nodeId, value);
      }
      break;
    case 'containerType':
      if (typeof actions.onContainerType === 'function') {
        actions.onContainerType(nodeId, value);
      }
      break;
    case 'plainEmitHeading':
      if (typeof actions.onPlainEmitHeading === 'function') {
        actions.onPlainEmitHeading(nodeId, value === true || value === 'true');
      }
      break;
    default:
      break;
  }
}

/**
 * Head inline chrome: document type picker + Head assembly settings descriptors.
 * Structure controls (object/array, mapping/sequence, MD types) are on-node.
 *
 * @param {object} project
 * @param {object} node
 * @param {StructureChromeActions} [actions]
 * @returns {HTMLElement}
 */
export function buildHeadStructurePanel(project, node, actions = {}) {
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
    if (typeof actions.onDocumentType === 'function') {
      actions.onDocumentType(node.id, typeSelect.value);
    }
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
        dispatchHeadControl(node.id, control, check.checked, actions);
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
        dispatchHeadControl(node.id, control, select.value, actions);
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
 * On-node Structure controls from documentStructure descriptors.
 *
 * @param {object} project
 * @param {object} node
 * @param {StructureChromeActions} [actions]
 * @returns {HTMLElement|null}
 */
export function buildStructureControlsRow(project, node, actions = {}) {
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
    if (control.kind === 'checkbox') {
      const wrap = document.createElement('label');
      wrap.className = 'node-struct-check';
      if (control.title) wrap.title = control.title;
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = control.value === true;
      check.setAttribute('aria-label', control.label || control.id);
      check.addEventListener('change', e => {
        e.stopPropagation();
        dispatchNodeStructureControl(node.id, control, check.checked, actions);
      });
      const text = document.createElement('span');
      text.textContent = control.label;
      wrap.appendChild(check);
      wrap.appendChild(text);
      row.appendChild(wrap);
      continue;
    }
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
      dispatchNodeStructureControl(node.id, control, select.value, actions);
    });
    row.appendChild(select);
  }

  return row.childNodes.length ? row : null;
}

/**
 * Document View Structure / Head-assembly bar for the focused node.
 * Same Dual-path descriptors as on-node chrome — no second structure model.
 *
 * @param {object} project
 * @param {object|null} focusedNode
 * @param {StructureChromeActions} [actions]
 * @returns {HTMLElement}
 */
export function buildDocumentViewStructureBar(
  project,
  focusedNode,
  actions = {}
) {
  const bar = document.createElement('div');
  bar.className = 'dv-structure-bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Document View structure');
  bar.addEventListener('mousedown', e => e.stopPropagation());
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  bar.addEventListener('dblclick', e => e.stopPropagation());

  const headId = project?.activeHeadId;
  const head =
    focusedNode && focusedNode.isHead
      ? focusedNode
      : headId && Array.isArray(project?.nodes)
        ? project.nodes.find(n => n.id === headId)
        : null;

  if (head && head.isHead) {
    const panel = buildHeadStructurePanel(project, head, actions);
    panel.classList.add('dv-structure-head');
    bar.appendChild(panel);
  }

  if (focusedNode && !focusedNode.isHead) {
    const row = buildStructureControlsRow(project, focusedNode, actions);
    if (row) {
      row.classList.add('dv-structure-node');
      bar.appendChild(row);
    }
  }

  if (!bar.childNodes.length) {
    bar.hidden = true;
  }
  return bar;
}

/** Document type options for Head type picker (shared constant). */
export { DOC_TYPE_OPTIONS };
