/**
 * YAML translator
 *
 * Emits graph structure as YAML-like text around free-form node content.
 * Never re-parses free-form content into a YAML AST (no type coercion).
 *
 * Rules (Product Spec §5.3 + dual-path tickets 3.9 / 3.10 + hardening 4.1):
 * - Regular node → title: value (mapping leaf)
 * - Multi-line values → block under key with structural indent
 * - Pre-structured multi-line bodies are left alone aside from structural pad
 *   (blank lines and user interior indent preserved)
 * - Sequence leaf (yamlIsSequence): each non-empty content line → one `- ` item
 * - Sequence container: each non-empty child → one item (≡ leaf lines)
 * - Mapping container → title: + nested indented children
 * - Empty mapping → title: {} (outline remains visible)
 * - Empty sequence → title: [] (outline remains visible)
 *
 * node.settings.yamlIsSequence swaps mapping ↔ sequence.
 * Indentation uses Head indentSize (significant whitespace).
 */

import { splitNonEmptyLines as splitNonEmptyLinesShared } from '../documentStructure.js';
import {
  joinDocumentSegments,
  pushChrome,
  pushTitle,
  pushBody
} from '../documentSegments.js';

/**
 * Non-empty trimmed lines (Dual-path). Re-export from documentStructure.
 * @param {string|null|undefined} text
 * @returns {string[]}
 */
export function splitNonEmptyLines(text) {
  return splitNonEmptyLinesShared(text);
}

/**
 * @typedef {object} YamlAssemblyNode
 * @property {string} id
 * @property {string} [title]
 * @property {string} [content]
 * @property {boolean} [isContainer]
 * @property {boolean} [yamlIsSequence]
 * @property {YamlAssemblyNode[]} [children]
 */

/**
 * @typedef {object} YamlTranslateOptions
 * @property {number} [indentSize] spaces per level (default 2)
 */

/**
 * Annotated emit for a forest of YAML assembly roots.
 *
 * @param {YamlAssemblyNode[]} roots
 * @param {YamlTranslateOptions} [options]
 * @returns {import('../documentSegments.js').DocumentSegment[]}
 */
export function emitYaml(roots, options = {}) {
  if (!roots || roots.length === 0) return [];

  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);
  const ctx = { unit };
  const out = [];
  let first = true;
  for (const node of roots) {
    if (!node) continue;
    if (isJunkMappingEntry(node)) continue;
    if (!first) pushChrome(out, '\n');
    first = false;
    emitMappingEntry(out, node, 0, ctx);
  }
  return out;
}

/**
 * Translate a forest of assembly tree roots to YAML-like text.
 *
 * @param {YamlAssemblyNode[]} roots
 * @param {YamlTranslateOptions} [options]
 * @returns {string}
 */
export function translateYaml(roots, options = {}) {
  return joinDocumentSegments(emitYaml(roots, options));
}

/**
 * `key: value` or `key:` + nested block at `depth`.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {YamlAssemblyNode} node
 * @param {number} depth
 * @param {{ unit: string }} ctx
 */
function emitMappingEntry(out, node, depth, ctx) {
  pushChrome(out, ctx.unit.repeat(depth));
  emitYamlKey(out, node);
  emitNodeBody(out, node, depth, ctx);
}

/**
 * YAML key as a title slot, with quoting chrome when formatKey quotes.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {YamlAssemblyNode} node
 */
function emitYamlKey(out, node) {
  const raw = String(node.title ?? '');
  const formatted = formatKey(raw);
  if (!raw) {
    pushChrome(out, '""');
    pushTitle(out, node, { text: '' });
    return;
  }
  if (formatted !== raw && formatted.startsWith('"') && formatted.endsWith('"')) {
    pushChrome(out, '"');
    pushTitle(out, node, { text: formatted.slice(1, -1) });
    pushChrome(out, '"');
    return;
  }
  pushTitle(out, node);
}

/**
 * Body of a node as mapping value (not including the key).
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {YamlAssemblyNode} node
 * @param {number} depth
 * @param {{ unit: string }} ctx
 */
function emitNodeBody(out, node, depth, ctx) {
  const isSeq = !!node.yamlIsSequence;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  if (!isContainer) {
    if (isSeq) {
      emitLeafSequenceBody(out, node, content, depth, ctx);
      return;
    }
    emitMappingLeafValue(out, node, content, depth, ctx);
    return;
  }

  if (isSeq) {
    emitSequenceBody(out, node, content, kids, depth, ctx);
    return;
  }
  emitMappingBody(out, node, content, kids, depth, ctx);
}

/**
 * Mapping leaf value (ticket 3.10).
 */
function emitMappingLeafValue(out, node, content, depth, ctx) {
  const raw = content ?? '';
  if (!raw.includes('\n')) {
    pushChrome(out, ': ');
    pushBody(out, node, { text: raw });
    return;
  }
  const nonEmpty = splitNonEmptyLines(raw);
  if (nonEmpty.length === 0) {
    pushChrome(out, ': ');
    pushBody(out, node, { text: '' });
    return;
  }
  pushChrome(out, ':\n');
  emitIndentedBlock(out, node, raw, depth + 1, ctx);
}

/**
 * Leaf sequence: non-empty content lines → `- ` items (≡ container children).
 */
function emitLeafSequenceBody(out, node, content, depth, ctx) {
  const inner = [];
  emitLeafSequenceItems(inner, node, content, depth, ctx);
  if (inner.length === 0) {
    pushChrome(out, ': [');
    pushBody(out, node, { text: '' });
    pushChrome(out, ']');
    return;
  }
  pushChrome(out, ':\n');
  out.push(...inner);
}

function emitLeafSequenceItems(out, node, content, depth, ctx) {
  const lines = splitNonEmptyLines(content);
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) pushChrome(out, '\n');
    emitContentAsSeqItem(out, node, lines[i], depth + 1, ctx);
  }
}

function emitMappingInner(out, node, content, kids, depth, ctx) {
  const hasContent = content.length > 0;
  if (hasContent) {
    emitIndentedBlock(out, node, content, depth + 1, ctx);
  }
  if (kids && kids.length > 0) {
    for (const child of kids) {
      if (!child || isJunkMappingEntry(child)) continue;
      if (out.length) pushChrome(out, '\n');
      emitMappingEntry(out, child, depth + 1, ctx);
    }
  }
}

function emitMappingBody(out, node, content, kids, depth, ctx) {
  const inner = [];
  emitMappingInner(inner, node, content, kids, depth, ctx);
  if (inner.length === 0) {
    pushChrome(out, ': {');
    pushBody(out, node, { text: '' });
    pushChrome(out, '}');
    return;
  }
  pushChrome(out, ':\n');
  out.push(...inner);
}

/**
 * Sequence container dual-path: content lines + children → item list.
 */
function emitSequenceItems(out, node, content, kids, depth, ctx) {
  for (const line of splitNonEmptyLines(content)) {
    if (out.length) pushChrome(out, '\n');
    emitContentAsSeqItem(out, node, line, depth + 1, ctx);
  }
  if (kids && kids.length > 0) {
    for (const child of kids) {
      if (!child || isEmptySeqElement(child)) continue;
      const start = out.length;
      if (start) pushChrome(out, '\n');
      const mark = out.length;
      emitSequenceItem(out, child, depth + 1, ctx);
      if (out.length === mark) {
        if (start) out.pop();
      }
    }
  }
}

function emitSequenceBody(out, node, content, kids, depth, ctx) {
  const inner = [];
  emitSequenceItems(inner, node, content, kids, depth, ctx);
  if (inner.length === 0) {
    pushChrome(out, ': [');
    pushBody(out, node, { text: '' });
    pushChrome(out, ']');
    return;
  }
  pushChrome(out, ':\n');
  out.push(...inner);
}

/**
 * Skip empty scalar children in sequences (no junk).
 */
function isEmptySeqElement(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.yamlIsSequence) return false; // leaf seq still emits []
  const content = node.content ?? '';
  const kids = Array.isArray(node.children) ? node.children : [];
  return content.trim() === '' && kids.length === 0;
}

/**
 * Skip empty title + empty content scalars in mappings (no junk keys).
 */
function isJunkMappingEntry(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.yamlIsSequence) return false;
  const title = String(node.title ?? '').trim();
  const content = String(node.content ?? '').trim();
  const kids = Array.isArray(node.children) ? node.children : [];
  return title === '' && content === '' && kids.length === 0;
}

/**
 * Free-form content as one sequence item at depth (the `- ` line depth).
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {YamlAssemblyNode} node
 * @param {string} content
 * @param {number} depth
 * @param {{ unit: string }} ctx
 */
function emitContentAsSeqItem(out, node, content, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const lines = String(content).split('\n');
  pushChrome(out, `${pad}- `);
  pushBody(out, node, { text: lines[0] });
  const cont = ctx.unit.repeat(depth + 1);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    pushChrome(out, '\n');
    if (line.length > 0) {
      pushChrome(out, cont);
      pushBody(out, node, { text: line });
    }
  }
}

/**
 * Sequence item for a child node at `depth` (indent of the `-`).
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {YamlAssemblyNode} node
 * @param {number} depth
 * @param {{ unit: string }} ctx
 */
function emitSequenceItem(out, node, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const isSeq = !!node.yamlIsSequence;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  if (!isContainer && !isSeq) {
    const lines = splitNonEmptyLines(content);
    if (lines.length === 0) return;
    if (lines.length === 1) {
      emitContentAsSeqItem(out, node, lines[0], depth, ctx);
      return;
    }
    emitContentAsSeqItem(out, node, content, depth, ctx);
    return;
  }

  if (isSeq) {
    const inner = [];
    if (isContainer) emitSequenceItems(inner, node, content, kids, depth, ctx);
    else emitLeafSequenceItems(inner, node, content, depth, ctx);
    if (inner.length === 0) {
      pushChrome(out, `${pad}- [`);
      pushBody(out, node, { text: '' });
      pushChrome(out, ']');
      return;
    }
    emitPrefixedDashBlock(out, inner, depth, ctx);
    return;
  }

  const inner = [];
  emitMappingInner(inner, node, content, kids, depth, ctx);
  if (inner.length === 0) {
    pushChrome(out, `${pad}- {`);
    pushBody(out, node, { text: '' });
    pushChrome(out, '}');
    return;
  }
  emitPrefixedDashBlock(out, inner, depth, ctx);
}

/**
 * Re-prefix a block indented as if under a key at `depth` so the first line
 * is `depth + "- "` and continuations align (ticket 3.9 nested items).
 *
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {import('../documentSegments.js').DocumentSegment[]} inner
 * @param {number} depth
 * @param {{ unit: string }} ctx
 */
function emitPrefixedDashBlock(out, inner, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const blockText = joinDocumentSegments(inner);
  if (!blockText) {
    pushChrome(out, `${pad}-`);
    return;
  }
  const lines = blockText.split('\n');
  const strip = ctx.unit.repeat(depth + 1);
  const stripped = lines.map(line =>
    line.startsWith(strip) ? line.slice(strip.length) : line
  );
  pushChrome(out, `${pad}- `);
  pushChrome(out, stripped[0] || '');
  const cont = pad + '  ';
  for (let i = 1; i < stripped.length; i++) {
    const line = stripped[i];
    pushChrome(out, '\n');
    if (line.length > 0) pushChrome(out, cont + line);
  }
  // Nested writable slots are flattened into chrome for this rare nested
  // mapping/sequence-as-item path so join stays identical to the old emit.
}

function emitIndentedBlock(out, node, text, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isLast = i === lines.length - 1;
    if (line.length > 0) {
      pushChrome(out, pad);
      pushBody(out, node, { text: line });
    }
    if (!isLast) pushChrome(out, '\n');
  }
}

/** YAML plain key — quote when special characters present */
export function formatYamlKey(title) {
  return formatKey(title);
}

function formatKey(title) {
  const t = String(title ?? '');
  if (!t) return '""';
  if (/[:#{}[\],&*!|>'"%@`]/.test(t) || /^\s|\s$/.test(t) || t.includes('\n')) {
    return JSON.stringify(t);
  }
  return t;
}
