/**
 * Document structure — Dual-path, Structure controls, assembly DTO, Head assembly settings.
 *
 * One deep module: callers, Document View chrome, and translators stop re-encoding
 * the same structure choices. See docs/adr/0001-document-structure-module.md.
 *
 * Authority:
 * - Head: document type + Head assembly settings (file-level emission)
 * - Node: Structure controls (local role under that document type)
 * - Dual-path: leaf multi-line content ≡ container children for list-like roles
 */

import { getHierarchyDepth, getNode } from './hierarchy.js';
import { isContextLayerNode } from './layers.js';

// ── Document type ─────────────────────────────────────────────────

/** @type {readonly string[]} */
export const DOCUMENT_TYPES = Object.freeze([
  'plain',
  'json',
  'yaml',
  'markdown',
  'code'
]);

/**
 * Normalize Head documentType for dispatch and control matrices.
 * Unknown values fall back to plain (0.2.4 testing decision).
 * @param {unknown} documentType
 * @returns {'plain'|'json'|'yaml'|'markdown'|'code'}
 */
export function normalizeDocumentType(documentType) {
  const t = (documentType || 'plain').toString().toLowerCase().trim();
  if (t === 'text' || t === 'plain' || t === 'plaintext') return 'plain';
  if (t === 'json') return 'json';
  if (t === 'yaml' || t === 'yml') return 'yaml';
  if (t === 'markdown' || t === 'md') return 'markdown';
  if (t === 'code') return 'code';
  return 'plain';
}

/** @type {readonly string[]} */
export const CODE_LANGUAGES = Object.freeze([
  'javascript',
  'html',
  'css',
  'python'
]);

export const DEFAULT_CODE_LANGUAGE = 'javascript';

const CODE_LANGUAGE_LABELS = {
  javascript: 'JavaScript',
  html: 'HTML',
  css: 'CSS',
  python: 'Python'
};

/**
 * @param {unknown} value
 * @returns {'javascript'|'html'|'css'|'python'}
 */
export function normalizeCodeLanguage(value) {
  const t = String(value ?? '')
    .toLowerCase()
    .trim();
  if (t === 'js' || t === 'javascript') return 'javascript';
  if (t === 'html' || t === 'htm') return 'html';
  if (t === 'css') return 'css';
  if (t === 'python' || t === 'py') return 'python';
  return DEFAULT_CODE_LANGUAGE;
}

/** @param {object|null|undefined} headNode */
export function readCodeLanguage(headNode) {
  const settings =
    headNode && headNode.settings && typeof headNode.settings === 'object'
      ? headNode.settings
      : {};
  return normalizeCodeLanguage(settings.codeLanguage);
}

/** Display label for a Code Head language (Package document-type module). */
export function codeLanguageLabel(value) {
  const lang = normalizeCodeLanguage(value);
  return CODE_LANGUAGE_LABELS[lang] || CODE_LANGUAGE_LABELS[DEFAULT_CODE_LANGUAGE];
}

/**
 * @param {object} headNode
 * @param {unknown} language
 * @returns {{ changed: boolean, value: string }}
 */
export function applyCodeLanguage(headNode, language) {
  const settings = ensureHeadSettings(headNode);
  const next = normalizeCodeLanguage(language);
  if (normalizeCodeLanguage(settings.codeLanguage) === next) {
    return { changed: false, value: next };
  }
  settings.codeLanguage = next;
  return { changed: true, value: next };
}

// ── Markdown Structure control values ─────────────────────────────

/** @type {readonly string[]} */
export const TITLE_TYPES = Object.freeze([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'hr',
  'plain'
]);

/** @type {readonly string[]} */
export const CONTENT_TYPES = Object.freeze([
  'paragraph',
  'ul',
  'ol',
  'code',
  'plain'
]);

/** @type {readonly string[]} */
export const CONTAINER_TYPES = Object.freeze(['none', 'ul', 'ol']);

export const DEFAULT_TITLE_TYPE = 'h1';
export const DEFAULT_CONTENT_TYPE = 'paragraph';
export const DEFAULT_CONTAINER_TYPE = 'none';

const TITLE_TYPE_LABELS = {
  h1: 'H1',
  h2: 'H2',
  h3: 'H3',
  h4: 'H4',
  h5: 'H5',
  h6: 'H6',
  blockquote: 'Quote',
  hr: 'HR',
  plain: 'Plain'
};

const CONTENT_TYPE_LABELS = {
  paragraph: 'Paragraph',
  ul: 'Bullets',
  ol: 'Numbered',
  code: 'Code',
  plain: 'Plain'
};

const CONTAINER_TYPE_LABELS = {
  none: 'Group',
  ul: 'List •',
  ol: 'List 1.'
};

/**
 * @param {unknown} value
 * @returns {'h1'|'h2'|'h3'|'h4'|'h5'|'h6'|'blockquote'|'hr'|'plain'}
 */
export function normalizeTitleType(value) {
  const t = String(value ?? '')
    .toLowerCase()
    .trim();
  if (TITLE_TYPES.includes(t)) return /** @type {any} */ (t);
  return DEFAULT_TITLE_TYPE;
}

/**
 * @param {unknown} value
 * @returns {'paragraph'|'ul'|'ol'|'code'|'plain'}
 */
export function normalizeContentType(value) {
  const t = String(value ?? '')
    .toLowerCase()
    .trim();
  if (CONTENT_TYPES.includes(t)) return /** @type {any} */ (t);
  return DEFAULT_CONTENT_TYPE;
}

/**
 * @param {unknown} value
 * @returns {'none'|'ul'|'ol'}
 */
export function normalizeContainerType(value) {
  const t = String(value ?? '')
    .toLowerCase()
    .trim();
  if (t === 'ul' || t === 'ol') return t;
  return DEFAULT_CONTAINER_TYPE;
}

/** True when this node is a structured list container (ul/ol). */
export function isListContainer(node) {
  if (!node || !node.isContainer) return false;
  const t = normalizeContainerType(node.containerType);
  return t === 'ul' || t === 'ol';
}

// ── Head assembly settings ────────────────────────────────────────

/** Default spaces per hierarchy level when Head has no indentSize */
export const DEFAULT_INDENT_SIZE = 2;

/**
 * Residual Head-level controls relevant to a document type.
 * Structure controls (object/array, mapping/sequence, MD types) are on-node.
 *
 * @param {unknown} documentType
 * @returns {{
 *   spacing: boolean,
 *   plainIndentHelp: boolean,
 *   indentSize: boolean,
 *   jsonLayout: boolean,
 *   structureOnNodesOnly: boolean,
 *   codeLanguage: boolean
 * }}
 */
export function residualHeadControls(documentType) {
  const t = normalizeDocumentType(documentType);
  if (t === 'json') {
    return {
      spacing: false,
      plainIndentHelp: false,
      indentSize: true,
      jsonLayout: true,
      structureOnNodesOnly: false,
      codeLanguage: false
    };
  }
  if (t === 'yaml') {
    return {
      spacing: false,
      plainIndentHelp: false,
      indentSize: true,
      jsonLayout: false,
      structureOnNodesOnly: false,
      codeLanguage: false
    };
  }
  if (t === 'markdown') {
    return {
      spacing: false,
      plainIndentHelp: false,
      indentSize: false,
      jsonLayout: false,
      structureOnNodesOnly: true,
      codeLanguage: false
    };
  }
  if (t === 'code') {
    return {
      spacing: false,
      plainIndentHelp: false,
      indentSize: false,
      jsonLayout: false,
      structureOnNodesOnly: false,
      codeLanguage: true
    };
  }
  return {
    spacing: true,
    plainIndentHelp: true,
    indentSize: true,
    jsonLayout: false,
    structureOnNodesOnly: false,
    codeLanguage: false
  };
}

/**
 * Resolve plain/JSON Head assembly settings for a Head.
 * Prefers Head.settings; migrates project.codeSpacing as fallback.
 *
 * @returns {{
 *   codeSpacing: 'single'|'double',
 *   indentSize: number,
 *   plainIndentHelp: boolean,
 *   jsonLayout: 'pretty'|'compact',
 *   codeLanguage: 'javascript'|'html'|'css'|'python'
 * }}
 */
export function resolveHeadAssemblySettings(project, headNode = null) {
  const head =
    headNode ||
    (project.activeHeadId ? getNode(project, project.activeHeadId) : null);
  const settings =
    head && head.settings && typeof head.settings === 'object'
      ? head.settings
      : {};

  let codeSpacing = settings.codeSpacing;
  if (codeSpacing !== 'single' && codeSpacing !== 'double') {
    codeSpacing = project.codeSpacing === 'single' ? 'single' : 'double';
  }

  let indentSize = settings.indentSize;
  if (!Number.isFinite(indentSize) || indentSize < 0) {
    indentSize = DEFAULT_INDENT_SIZE;
  } else {
    indentSize = Math.floor(indentSize);
  }

  const plainIndentHelp = settings.plainIndentHelp === true;

  const jsonLayout =
    String(settings.jsonLayout || '').toLowerCase() === 'compact'
      ? 'compact'
      : 'pretty';

  const codeLanguage = normalizeCodeLanguage(settings.codeLanguage);

  return { codeSpacing, indentSize, plainIndentHelp, jsonLayout, codeLanguage };
}

/**
 * Ensure a Head node has a settings object (in-place).
 */
export function ensureHeadSettings(headNode) {
  if (!headNode) return null;
  if (!headNode.settings || typeof headNode.settings !== 'object') {
    headNode.settings = {};
  }
  return headNode.settings;
}

/**
 * Ensure a node has a settings object (in-place).
 */
export function ensureNodeSettings(node) {
  if (!node) return null;
  if (!node.settings || typeof node.settings !== 'object') {
    node.settings = {};
  }
  return node.settings;
}

// ── Structure control reads (normalized) ──────────────────────────

/** @param {object|null|undefined} node */
export function readJsonIsArray(node) {
  if (!node || !node.settings) return false;
  return node.settings.jsonIsArray === true;
}

/** @param {object|null|undefined} node */
export function readYamlIsSequence(node) {
  if (!node || !node.settings) return false;
  return node.settings.yamlIsSequence === true;
}

/** Per-container Plain heading emission (off by default). */
export function readPlainEmitHeading(node) {
  if (!node || !node.isContainer || !node.settings) return false;
  return node.settings.plainEmitHeading === true;
}

/** @param {object|null|undefined} node */
export function readTitleType(node) {
  if (!node) return DEFAULT_TITLE_TYPE;
  return normalizeTitleType(node.titleType);
}

/** @param {object|null|undefined} node */
export function readContentType(node) {
  if (!node) return DEFAULT_CONTENT_TYPE;
  return normalizeContentType(node.contentType);
}

/** @param {object|null|undefined} node */
export function readContainerType(node) {
  if (!node) return DEFAULT_CONTAINER_TYPE;
  return normalizeContainerType(node.containerType);
}

// ── Domain mutators (mutate node; no undo/autosave) ───────────────
// State: pushUndo if will change → call mutator → scheduleAutosave.

/**
 * @param {object} node
 * @param {boolean} isArray
 * @returns {{ changed: boolean, value: boolean }}
 */
export function applyJsonIsArray(node, isArray) {
  const settings = ensureNodeSettings(node);
  const next = isArray === true;
  if (settings.jsonIsArray === next) return { changed: false, value: next };
  settings.jsonIsArray = next;
  return { changed: true, value: next };
}

/**
 * @param {object} node
 * @returns {{ changed: boolean, value: boolean }}
 */
export function applyToggleJsonIsArray(node) {
  return applyJsonIsArray(node, !readJsonIsArray(node));
}

/**
 * @param {object} node
 * @param {boolean} isSequence
 * @returns {{ changed: boolean, value: boolean }}
 */
export function applyYamlIsSequence(node, isSequence) {
  const settings = ensureNodeSettings(node);
  const next = isSequence === true;
  if (settings.yamlIsSequence === next) return { changed: false, value: next };
  settings.yamlIsSequence = next;
  return { changed: true, value: next };
}

/**
 * @param {object} node
 * @returns {{ changed: boolean, value: boolean }}
 */
export function applyToggleYamlIsSequence(node) {
  return applyYamlIsSequence(node, !readYamlIsSequence(node));
}

/**
 * @param {object} node
 * @param {boolean} emitHeading
 * @returns {{ changed: boolean, value: boolean }}
 */
export function applyPlainEmitHeading(node, emitHeading) {
  const settings = ensureNodeSettings(node);
  const next = emitHeading === true;
  if (settings.plainEmitHeading === next) return { changed: false, value: next };
  settings.plainEmitHeading = next;
  return { changed: true, value: next };
}

/**
 * @param {object} node
 * @param {string} titleType
 * @returns {{ changed: boolean, value: string }}
 */
export function applyTitleType(node, titleType) {
  const next = normalizeTitleType(titleType);
  if (normalizeTitleType(node.titleType) === next) {
    return { changed: false, value: next };
  }
  node.titleType = next;
  return { changed: true, value: next };
}

/**
 * @param {object} node
 * @param {string} contentType
 * @returns {{ changed: boolean, value: string }}
 */
export function applyContentType(node, contentType) {
  const next = normalizeContentType(contentType);
  if (normalizeContentType(node.contentType) === next) {
    return { changed: false, value: next };
  }
  node.contentType = next;
  return { changed: true, value: next };
}

/**
 * @param {object} node
 * @param {string} containerType
 * @returns {{ changed: boolean, value: string }}
 */
export function applyContainerType(node, containerType) {
  const next = normalizeContainerType(containerType);
  if (normalizeContainerType(node.containerType) === next) {
    return { changed: false, value: next };
  }
  node.containerType = next;
  return { changed: true, value: next };
}

// ── Dual-path helpers ─────────────────────────────────────────────

/**
 * Non-empty trimmed lines of free-form text (blank lines dropped).
 * Shared Dual-path leaf path for JSON arrays, YAML sequences, MD lists.
 * @param {string|null|undefined} text
 * @returns {string[]}
 */
export function splitNonEmptyLines(text) {
  const lines = [];
  for (const line of String(text ?? '').split('\n')) {
    const t = line.trim();
    if (t) lines.push(t);
  }
  return lines;
}

/**
 * Dual-path content side: non-empty lines as list pieces.
 * Translators that support pre-structured bodies must branch before this.
 * @param {string|null|undefined} content
 * @returns {string[]}
 */
export function listPiecesFromContent(content) {
  return splitNonEmptyLines(content);
}

/**
 * Merge Dual-path content lines with pre-extracted child piece strings.
 * Nested/structured children stay translator-local; pass only plain piece texts.
 *
 * @param {string|null|undefined} content
 * @param {Iterable<string|null|undefined>} [childTexts]
 * @returns {string[]}
 */
export function listPiecesFromContentAndChildTexts(content, childTexts = []) {
  const pieces = listPiecesFromContent(content);
  for (const t of childTexts) {
    const s = String(t ?? '').trim();
    if (s) pieces.push(s);
  }
  return pieces;
}

/**
 * Plain scalar text equivalent to one Dual-path leaf line (or multi-line body).
 * Returns null when the node is list-structured or a container (caller emits nested).
 *
 * @param {object|null|undefined} node assembly or graph-like node
 * @returns {string|null}
 */
export function plainListPieceText(node) {
  if (!node) return null;
  if (node.isContainer) return null;
  if (node.jsonIsArray || node.yamlIsSequence) return null;
  const ct = node.contentType != null ? normalizeContentType(node.contentType) : null;
  if (ct === 'ul' || ct === 'ol') return null;
  const content = node.content ?? '';
  const lines = splitNonEmptyLines(content);
  if (lines.length === 0) return null;
  if (lines.length === 1) return lines[0];
  // Multi-line free-form body as one piece (YAML sequence path preserves body)
  return String(content).replace(/\s+$/u, '') || null;
}

// ── Assembly DTO ──────────────────────────────────────────────────

/**
 * Indent depth for a node under containers with applyIndentation.
 * @param {object} project
 * @param {string} nodeId
 */
export function getNodeIndentDepth(project, nodeId) {
  return getHierarchyDepth(project, nodeId);
}

/**
 * Build ordered assembly items (non-Head) with structure fields normalized.
 * Shared flat input shape for plain (and simple) translators.
 *
 * @param {object} project
 * @param {string[]} orderedIds
 * @returns {object[]}
 */
export function buildAssemblyItems(project, orderedIds) {
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]));
  const items = [];

  for (const id of orderedIds) {
    const node = nodeMap.get(id);
    if (!node || node.isHead || id === project.activeHeadId) continue;

    items.push({
      id,
      title: node.title || '',
      content: node.content || '',
      isContainer: !!node.isContainer,
      indentDepth: getNodeIndentDepth(project, id),
      jsonIsArray: readJsonIsArray(node),
      yamlIsSequence: readYamlIsSequence(node),
      emitHeading: readPlainEmitHeading(node),
      titleType: readTitleType(node),
      contentType: readContentType(node),
      containerType: readContainerType(node),
      parentId: node.parentId || null
    });
  }

  return items;
}

/**
 * Build a forest of assembly nodes for structured translators (JSON / YAML / MD).
 * Children follow assembly order; only nodes present in orderedIds are included.
 *
 * @param {object} project
 * @param {string[]} orderedIds
 * @returns {Array<object>}
 */
export function buildAssemblyTree(project, orderedIds) {
  const flat = buildAssemblyItems(project, orderedIds);
  const byId = new Map();
  for (const item of flat) {
    byId.set(item.id, { ...item, children: [] });
  }

  const roots = [];
  for (const item of flat) {
    const node = byId.get(item.id);
    const parentId = item.parentId;
    if (parentId && byId.has(parentId)) {
      byId.get(parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

// ── Declarative control descriptors (view/menu consumers) ─────────

/**
 * @typedef {object} ControlOption
 * @property {string} value
 * @property {string} label
 */

/**
 * @typedef {object} ControlDescriptor
 * @property {string} id
 * @property {'select'|'checkbox'|'note'} kind
 * @property {string} label
 * @property {string} [title]
 * @property {string|boolean} [value]
 * @property {ControlOption[]} [options]
 * @property {boolean} [disabled]
 * @property {'node'|'head'} scope
 * @property {string} [action] callback key for apply (e.g. 'jsonStructure', 'titleType')
 */

/**
 * Structure controls for a non-Head node under the Active Head's document type.
 * Empty for Plain leaves (containers get a heading toggle) and for Heads.
 *
 * @param {object} project
 * @param {object} node
 * @param {object|null} [headNode] defaults to active Head
 * @returns {ControlDescriptor[]}
 */
export function structureControlsForNode(project, node, headNode = null) {
  if (!node || node.isHead) return [];

  const head =
    headNode ||
    (project.activeHeadId ? getNode(project, project.activeHeadId) : null);
  const docType = normalizeDocumentType(head?.documentType);

  if (docType === 'json') {
    const isArray = readJsonIsArray(node);
    return [
      {
        id: 'jsonStructure',
        kind: 'select',
        label: 'JSON structure',
        title:
          'JSON structure: Object {} (title=key, content=value) or Array [] (each content line is an element)',
        value: isArray ? 'array' : 'object',
        options: [
          { value: 'object', label: 'Object {}' },
          { value: 'array', label: 'Array []' }
        ],
        scope: 'node',
        action: 'jsonStructure'
      }
    ];
  }

  if (docType === 'yaml') {
    const isSeq = readYamlIsSequence(node);
    return [
      {
        id: 'yamlStructure',
        kind: 'select',
        label: 'YAML structure',
        title:
          'YAML structure: Mapping (title=key, content=value) or Sequence (each content line is a list item)',
        value: isSeq ? 'sequence' : 'mapping',
        options: [
          { value: 'mapping', label: 'Mapping' },
          { value: 'sequence', label: 'Sequence' }
        ],
        scope: 'node',
        action: 'yamlStructure'
      }
    ];
  }

  if (docType === 'markdown') {
    const titleType = readTitleType(node);
    const contentType = readContentType(node);
    const containerType = readContainerType(node);
    const isContainer = !!node.isContainer;

    /** @type {ControlDescriptor[]} */
    const controls = [
      {
        id: 'titleType',
        kind: 'select',
        label: 'Title type',
        title: 'Title type (Markdown)',
        value: titleType,
        options: TITLE_TYPES.map(val => ({
          value: val,
          label: TITLE_TYPE_LABELS[val] || val
        })),
        scope: 'node',
        action: 'titleType'
      }
    ];

    if (isContainer) {
      controls.push({
        id: 'containerType',
        kind: 'select',
        label: 'Container list type',
        title:
          'Container list type: children become list items (ul/ol), or plain group',
        value: containerType,
        options: CONTAINER_TYPES.map(val => ({
          value: val,
          label: CONTAINER_TYPE_LABELS[val] || val
        })),
        scope: 'node',
        action: 'containerType'
      });
      // Content type only when container is a plain group (not structured list)
      if (containerType === 'none') {
        controls.push(contentTypeControl(contentType));
      }
    } else {
      controls.push(contentTypeControl(contentType));
    }

    return controls;
  }

  if (docType === 'plain' && node.isContainer) {
    return [
      {
        id: 'plainEmitHeading',
        kind: 'checkbox',
        label: 'Heading',
        title:
          'When on, emit this container’s title as a section heading in Document View',
        value: readPlainEmitHeading(node),
        scope: 'node',
        action: 'plainEmitHeading'
      }
    ];
  }

  return [];
}

/** @param {string} contentType */
function contentTypeControl(contentType) {
  return {
    id: 'contentType',
    kind: 'select',
    label: 'Content type',
    title:
      'Content type (Markdown). Leaf ul/ol: one list item per non-empty line.',
    value: contentType,
    options: CONTENT_TYPES.map(val => ({
      value: val,
      label: CONTENT_TYPE_LABELS[val] || val
    })),
    scope: 'node',
    action: 'contentType'
  };
}

/**
 * Head assembly setting controls for inline Head chrome / gear menus.
 * Does not include document-type picker (that is Head identity, not assembly settings).
 *
 * @param {object} project
 * @param {object} headNode
 * @returns {ControlDescriptor[]}
 */
export function headAssemblyControls(project, headNode) {
  if (!headNode) return [];
  const docType = normalizeDocumentType(headNode.documentType);
  const residual = residualHeadControls(docType);
  const settings = resolveHeadAssemblySettings(project, headNode);

  /** @type {ControlDescriptor[]} */
  const controls = [];

  if (residual.structureOnNodesOnly) {
    controls.push({
      id: 'structureOnNodesNote',
      kind: 'note',
      label: 'Structure is set on each node (title / content / list types).',
      scope: 'head'
    });
    return controls;
  }

  if (residual.codeLanguage) {
    controls.push({
      id: 'codeLanguage',
      kind: 'select',
      label: 'Language',
      title: 'Comment style and export extension for this Code Head',
      value: settings.codeLanguage,
      options: CODE_LANGUAGES.map(val => ({
        value: val,
        label: CODE_LANGUAGE_LABELS[val] || val
      })),
      scope: 'head',
      action: 'codeLanguage'
    });
  }

  if (residual.spacing) {
    controls.push({
      id: 'codeSpacing',
      kind: 'select',
      label: 'Spacing',
      title: 'Gap between nodes in Document View',
      value: settings.codeSpacing,
      options: [
        { value: 'double', label: 'Double' },
        { value: 'single', label: 'Single' }
      ],
      scope: 'head',
      action: 'codeSpacing'
    });
  }

  if (residual.plainIndentHelp) {
    controls.push({
      id: 'plainIndentHelp',
      kind: 'checkbox',
      label: 'First-line indent',
      title:
        'When on, apply Word-style first-line indent only (never reformats your content)',
      value: settings.plainIndentHelp === true,
      scope: 'head',
      action: 'plainIndentHelp'
    });
  }

  if (residual.jsonLayout) {
    controls.push({
      id: 'jsonLayout',
      kind: 'select',
      label: 'Layout',
      title: 'JSON layout: pretty (multi-line) or compact (single-line objects)',
      value: settings.jsonLayout,
      options: [
        { value: 'pretty', label: 'Pretty' },
        { value: 'compact', label: 'Compact' }
      ],
      scope: 'head',
      action: 'jsonLayout'
    });
  }

  if (residual.indentSize) {
    const indentDisabled =
      (residual.plainIndentHelp &&
        settings.plainIndentHelp !== true &&
        docType === 'plain') ||
      (residual.jsonLayout && settings.jsonLayout === 'compact');
    let indentTitle = 'Spaces per indent level in Document View';
    if (docType === 'plain') {
      indentTitle = 'Spaces per indent level (first-line help)';
    } else if (docType === 'json') {
      indentTitle = 'Spaces per indent level (pretty layout)';
    } else if (docType === 'yaml') {
      indentTitle = 'Spaces per indent level (YAML significant whitespace)';
    }
    const sizeVal = Number.isFinite(settings.indentSize)
      ? String(settings.indentSize)
      : String(DEFAULT_INDENT_SIZE);
    controls.push({
      id: 'indentSize',
      kind: 'select',
      label: 'Indent',
      title: indentTitle,
      value: sizeVal,
      options: [
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' }
      ],
      disabled: !!indentDisabled,
      scope: 'head',
      action: 'indentSize'
    });
  }

  return controls;
}

/**
 * Active Head document type for a project (convenience for views).
 * @param {object} project
 * @returns {'plain'|'json'|'yaml'|'markdown'|'code'}
 */
export function activeDocumentType(project) {
  if (!project?.activeHeadId) return 'plain';
  const head = getNode(project, project.activeHeadId);
  return normalizeDocumentType(head?.documentType);
}

/**
 * Title-field placeholder for canvas (and Document View heading area).
 * Follows Decisions §9: document type + Structure control. Head and Plan
 * titles are not document-structure fields and keep their existing copy.
 *
 * @param {object} project
 * @param {object} node
 * @param {object|null} [headNode] defaults to active Head
 * @returns {string}
 */
export function titlePlaceholder(project, node, headNode = null) {
  if (!node) return 'label';
  if (node.isHead) return 'title / note';
  if (isContextLayerNode(node)) return 'title';

  const head =
    headNode ||
    (project?.activeHeadId ? getNode(project, project.activeHeadId) : null);
  const docType = normalizeDocumentType(head?.documentType);

  if (docType === 'plain') {
    if (node.isContainer && readPlainEmitHeading(node)) return 'heading';
    return 'label';
  }

  if (docType === 'json' || docType === 'yaml') {
    const parent =
      node.parentId && project ? getNode(project, node.parentId) : null;
    const parentIsList =
      docType === 'json' ? readJsonIsArray(parent) : readYamlIsSequence(parent);
    return parentIsList ? 'item' : 'key';
  }

  if (docType === 'markdown') {
    return TITLE_TYPE_LABELS[readTitleType(node)] || 'H1';
  }

  if (docType === 'code') return 'comment';

  return 'label';
}
