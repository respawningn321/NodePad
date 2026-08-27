/**
 * Document View slot model — title/body fields plus protected Head chrome.
 *
 * Translators still own assembled text. This module partitions the Active
 * path into writable title/body slots and non-writable chrome (`//`, comment
 * wrappers, JSON `{}` `[]`, Markdown heading marks). Views render the
 * segments; they do not parse the assembled dump.
 *
 * See Decisions §8 and ADR-0001.
 */

import { getNode } from './hierarchy.js';
import {
  getReachableNodes,
  orderNodesForAssembly,
  normalizeDocumentType,
  resolveHeadAssemblySettings,
  buildAssemblyItems,
  buildAssemblyTree
} from './assembler.js';
import {
  normalizeTitleType,
  normalizeContentType,
  normalizeCodeLanguage,
  DEFAULT_INDENT_SIZE
} from './documentStructure.js';
import {
  commentWrappers,
  commentGutter
} from './translators/code.js';
import { formatYamlKey } from './translators/yaml.js';

/** @typedef {'chrome'|'title'|'body'} SlotKind */

/**
 * @typedef {object} DocumentSegment
 * @property {SlotKind} kind
 * @property {string} text
 * @property {string} [nodeId]
 * @property {'title'|'content'} [field]
 * @property {string} [placeholder]
 */

/**
 * @param {DocumentSegment|null|undefined} seg
 * @returns {boolean}
 */
export function isWritableSegment(seg) {
  if (!seg) return false;
  if (seg.kind !== 'title' && seg.kind !== 'body') return false;
  return seg.field === 'title' || seg.field === 'content';
}

/**
 * Write a Document View slot onto a node. Title/body only — never
 * create, delete, or reparent.
 *
 * @param {object} node
 * @param {string} field
 * @param {unknown} text
 * @returns {boolean}
 */
export function applySlotWrite(node, field, text) {
  if (!node || typeof node !== 'object') return false;
  const value = String(text ?? '');
  if (field === 'title') {
    node.title = value;
    return true;
  }
  if (field === 'content' || field === 'body') {
    node.content = value;
    return true;
  }
  return false;
}

/**
 * Highlight owner for each slot segment. Title + body of one node (and the
 * chrome between them, plus glued heading/comment marks) share an id so
 * Document View can ring the whole node, not each line.
 *
 * @param {DocumentSegment[]} slots
 * @returns {(string|null)[]}
 */
export function slotHighlightOwners(slots) {
  const list = Array.isArray(slots) ? slots : [];
  const owners = list.map(s => (s && s.nodeId) || null);

  for (let i = 0; i < list.length; i++) {
    if (owners[i]) continue;
    let prev = null;
    let next = null;
    for (let j = i - 1; j >= 0; j--) {
      if (owners[j]) {
        prev = owners[j];
        break;
      }
    }
    for (let j = i + 1; j < list.length; j++) {
      if (owners[j]) {
        next = owners[j];
        break;
      }
    }
    if (prev && prev === next) owners[i] = prev;
  }

  for (let i = 0; i < list.length; i++) {
    if (owners[i] || !list[i] || list[i].kind !== 'chrome') continue;
    const role = list[i].role;
    const text = list[i].text || '';
    let next = null;
    let nextKind = null;
    for (let j = i + 1; j < list.length; j++) {
      if (list[j] && list[j].nodeId) {
        next = list[j].nodeId;
        nextKind = list[j].kind;
        break;
      }
      if (owners[j]) break;
    }
    if (!next) continue;
    const glueToTitle =
      nextKind === 'title' &&
      (text === '"' ||
        text === '> ' ||
        /^#{1,6} $/.test(text) ||
        text === '// ' ||
        text === '//');
    if (role === 'comment-prefix' || glueToTitle) owners[i] = next;
  }

  for (let i = 0; i < list.length; i++) {
    if (owners[i] || !list[i] || list[i].role !== 'comment-suffix') continue;
    for (let j = i - 1; j >= 0; j--) {
      if (owners[j]) {
        owners[i] = owners[j];
        break;
      }
    }
  }

  return owners;
}

/**
 * Slot segments for the Active Head's Active path, in assembly order.
 *
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts]
 * @returns {DocumentSegment[]}
 */
export function buildDocumentSlots(project, opts = {}) {
  if (!project) return [];
  const reachable = opts.reachable || getReachableNodes(project);
  if (!reachable || reachable.size === 0) return [];

  const order = orderNodesForAssembly(project, reachable);
  if (order.length === 0) return [];

  const headId = project.activeHeadId;
  const head = headId ? getNode(project, headId) : null;
  const docType = normalizeDocumentType(head?.documentType);
  const headSettings = resolveHeadAssemblySettings(project, head);
  const ctx = { project, head, headSettings };

  switch (docType) {
    case 'json':
      return jsonSlots(buildAssemblyTree(project, order), ctx);
    case 'yaml':
      return yamlSlots(buildAssemblyTree(project, order), ctx);
    case 'markdown':
      return markdownSlots(buildAssemblyTree(project, order), ctx);
    case 'code':
      return codeSlots(buildAssemblyItems(project, order), ctx);
    case 'plain':
    default:
      return plainSlots(buildAssemblyItems(project, order), ctx);
  }
}

// ── Segment helpers ───────────────────────────────────────────────

function chrome(out, text, extra = {}) {
  if (text == null || text === '') return;
  out.push({ kind: 'chrome', text: String(text), ...extra });
}

function titleSeg(out, ctx, item, extra = {}) {
  if (!item || !item.id) return;
  out.push({
    kind: 'title',
    field: 'title',
    nodeId: item.id,
    text: String(item.title ?? ''),
    ...extra
  });
}

function bodySeg(out, ctx, item) {
  if (!item || !item.id) return;
  out.push({
    kind: 'body',
    field: 'content',
    nodeId: item.id,
    text: String(item.content ?? ''),
    placeholder: ''
  });
}

function indentUnit(ctx) {
  const n = ctx.headSettings?.indentSize;
  const size =
    Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_INDENT_SIZE;
  return ' '.repeat(size);
}

function padAt(ctx, depth) {
  return indentUnit(ctx).repeat(Math.max(0, depth));
}

function spacingJoiner(ctx) {
  return ctx.headSettings?.codeSpacing === 'single' ? '\n' : '\n\n';
}

// ── Plain ─────────────────────────────────────────────────────────

function plainSlots(items, ctx) {
  const out = [];
  const joiner = spacingJoiner(ctx);
  let first = true;
  for (const item of items) {
    if (!item) continue;
    if (!first) chrome(out, joiner);
    first = false;
    if (item.isContainer && item.emitHeading) {
      chrome(out, '// ');
      titleSeg(out, ctx, item);
      chrome(out, '\n');
      bodySeg(out, ctx, item);
    } else {
      bodySeg(out, ctx, item);
    }
  }
  return out;
}

// ── Code ──────────────────────────────────────────────────────────

function codeSlots(items, ctx) {
  const out = [];
  const joiner = spacingJoiner(ctx);
  const language = ctx.headSettings?.codeLanguage;
  const commentLang = normalizeCodeLanguage(language);
  let first = true;
  for (const item of items) {
    if (!item) continue;
    if (!first) chrome(out, joiner);
    first = false;
    const title = String(item.title ?? '');
    const titled = title.trim() !== '';
    if (titled) {
      const wrap = commentWrappers(language, title);
      if (wrap.linePrefix) {
        chrome(out, commentGutter(wrap.linePrefix, title), {
          role: 'comment-prefix'
        });
      } else {
        chrome(out, wrap.prefix, { role: 'comment-prefix' });
      }
      titleSeg(out, ctx, item, { commentLang });
      chrome(out, wrap.suffix, { role: 'comment-suffix' });
      chrome(out, '\n');
    }
    bodySeg(out, ctx, item);
  }
  return out;
}

// ── JSON ──────────────────────────────────────────────────────────

function isJunkJsonObject(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.jsonIsArray) return false;
  const title = String(node.title ?? '').trim();
  const content = String(node.content ?? '').trim();
  const kids = Array.isArray(node.children) ? node.children : [];
  return title === '' && content === '' && kids.length === 0;
}

function jsonSlots(roots, ctx) {
  const out = [];
  chrome(out, '{\n');
  emitJsonObjectEntries(out, ctx, roots, 1);
  chrome(out, '\n}');
  return out;
}

function emitJsonObjectEntries(out, ctx, nodes, depth) {
  if (!nodes || nodes.length === 0) return;
  let first = true;
  for (const node of nodes) {
    if (!node || isJunkJsonObject(node)) continue;
    if (!first) chrome(out, ',\n');
    first = false;
    chrome(out, padAt(ctx, depth));
    chrome(out, '"');
    titleSeg(out, ctx, node);
    chrome(out, '": ');
    emitJsonValue(out, ctx, node, depth);
  }
}

function emitJsonValue(out, ctx, node, depth) {
  const isArray = !!node.jsonIsArray;
  const kids = Array.isArray(node.children) ? node.children : [];
  if (!node.isContainer) {
    if (isArray) {
      chrome(out, '[');
      bodySeg(out, ctx, node);
      chrome(out, ']');
      return;
    }
    bodySeg(out, ctx, node);
    return;
  }
  if (isArray) {
    chrome(out, '[');
    bodySeg(out, ctx, node);
    emitJsonArrayKids(out, ctx, kids, depth + 1, String(node.content ?? '').length > 0);
    chrome(out, ']');
    return;
  }
  chrome(out, '{');
  bodySeg(out, ctx, node);
  if (kids.length) {
    chrome(out, '\n');
    emitJsonObjectEntries(out, ctx, kids, depth + 1);
    chrome(out, '\n' + padAt(ctx, depth));
  }
  chrome(out, '}');
}

function emitJsonArrayKids(out, ctx, kids, depth, afterBody) {
  if (!kids || kids.length === 0) return;
  let first = !afterBody;
  for (const child of kids) {
    if (!child) continue;
    if (!first) chrome(out, ', ');
    first = false;
    if (!child.isContainer && !child.jsonIsArray) {
      bodySeg(out, ctx, child);
    } else {
      emitJsonValue(out, ctx, child, depth);
    }
  }
}

// ── YAML ──────────────────────────────────────────────────────────

function isJunkYamlMapping(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.yamlIsSequence) return false;
  const title = String(node.title ?? '').trim();
  const content = String(node.content ?? '').trim();
  const kids = Array.isArray(node.children) ? node.children : [];
  return title === '' && content === '' && kids.length === 0;
}

function yamlSlots(roots, ctx) {
  const out = [];
  let first = true;
  for (const node of roots || []) {
    if (!node || isJunkYamlMapping(node)) continue;
    if (!first) chrome(out, '\n');
    first = false;
    emitYamlMappingEntry(out, ctx, node, 0);
  }
  return out;
}

function emitYamlKey(out, ctx, node) {
  const raw = String(node.title ?? '');
  const formatted = formatYamlKey(raw);
  if (formatted !== raw && formatted.startsWith('"')) {
    chrome(out, '"');
    titleSeg(out, ctx, node);
    chrome(out, '"');
    return;
  }
  titleSeg(out, ctx, node);
}

function emitYamlMappingEntry(out, ctx, node, depth) {
  chrome(out, padAt(ctx, depth));
  emitYamlKey(out, ctx, node);
  const isSeq = !!node.yamlIsSequence;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = String(node.content ?? '');

  if (!node.isContainer) {
    if (isSeq) {
      if (!String(node.content ?? '').trim()) {
        chrome(out, ': [');
        bodySeg(out, ctx, node);
        chrome(out, ']');
      } else {
        chrome(out, ':\n');
        chrome(out, padAt(ctx, depth + 1) + '- ');
        bodySeg(out, ctx, node);
      }
      return;
    }
    chrome(out, ': ');
    bodySeg(out, ctx, node);
    return;
  }

  if (isSeq) {
    if (!content && kids.length === 0) {
      chrome(out, ': [');
      bodySeg(out, ctx, node);
      chrome(out, ']');
      return;
    }
    chrome(out, ':\n');
    chrome(out, padAt(ctx, depth + 1));
    chrome(out, '- ');
    bodySeg(out, ctx, node);
    for (const child of kids) {
      if (!child) continue;
      chrome(out, '\n' + padAt(ctx, depth + 1) + '- ');
      if (!child.isContainer && !child.yamlIsSequence) {
        bodySeg(out, ctx, child);
      } else {
        emitYamlValueAsItem(out, ctx, child, depth + 1);
      }
    }
    return;
  }

  if (!content && kids.length === 0) {
    chrome(out, ': {');
    bodySeg(out, ctx, node);
    chrome(out, '}');
    return;
  }
  chrome(out, ':\n');
  chrome(out, padAt(ctx, depth + 1));
  bodySeg(out, ctx, node);
  for (const child of kids) {
    if (!child || isJunkYamlMapping(child)) continue;
    chrome(out, '\n');
    emitYamlMappingEntry(out, ctx, child, depth + 1);
  }
}

function emitYamlValueAsItem(out, ctx, node, depth) {
  if (node.yamlIsSequence) {
    chrome(out, '[');
    bodySeg(out, ctx, node);
    chrome(out, ']');
    return;
  }
  if (node.isContainer) {
    chrome(out, '{');
    bodySeg(out, ctx, node);
    chrome(out, '}');
    const kids = Array.isArray(node.children) ? node.children : [];
    for (const child of kids) {
      if (!child || isJunkYamlMapping(child)) continue;
      chrome(out, '\n');
      emitYamlMappingEntry(out, ctx, child, depth + 1);
    }
    return;
  }
  bodySeg(out, ctx, node);
}

// ── Markdown ──────────────────────────────────────────────────────

function mdTitlePrefix(titleType) {
  const t = normalizeTitleType(titleType);
  if (t === 'hr') return null;
  if (t === 'blockquote') return '> ';
  if (t === 'plain') return '';
  const level = Number(String(t).slice(1));
  if (level >= 1 && level <= 6) return `${'#'.repeat(level)} `;
  return '';
}

function markdownSlots(roots, ctx) {
  const out = [];
  emitMarkdownNodes(out, ctx, roots);
  return out;
}

function emitMarkdownNodes(out, ctx, nodes) {
  if (!nodes || nodes.length === 0) return;
  let first = true;
  for (const node of nodes) {
    if (!node) continue;
    if (!first) chrome(out, '\n\n');
    first = false;
    emitMarkdownNode(out, ctx, node);
  }
}

function emitMarkdownNode(out, ctx, node) {
  const prefix = mdTitlePrefix(node.titleType);
  if (prefix === null) {
    chrome(out, '---');
  } else {
    if (prefix) chrome(out, prefix);
    titleSeg(out, ctx, node);
  }
  chrome(out, '\n');
  const contentType = normalizeContentType(node.contentType);
  if (contentType === 'code') {
    chrome(out, '```\n');
    bodySeg(out, ctx, node);
    chrome(out, '\n```');
  } else {
    bodySeg(out, ctx, node);
  }
  const kids = Array.isArray(node.children) ? node.children : [];
  if (kids.length) {
    chrome(out, '\n\n');
    emitMarkdownNodes(out, ctx, kids);
  }
}
