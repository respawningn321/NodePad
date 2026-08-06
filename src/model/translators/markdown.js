/**
 * Markdown translator
 *
 * Dual-path lists (isomorphic output):
 * - Leaf: contentType ul/ol → split content by non-empty lines, prefix each.
 * - Container: containerType ul/ol → each direct child is one list item;
 *   child list-containers nest with consistent indentation.
 *
 * Independent fields:
 * - titleType: h1–h6 | blockquote | hr | plain  (default h1)
 * - contentType: paragraph | ul | ol | code | plain  (default paragraph)
 * - containerType: none | ul | ol  (default none; only meaningful on containers)
 *
 * Changing one field never forces a change on the others.
 *
 * Edge cases (ticket 4.1):
 * - Empty containers still emit title chrome (heading / list title) so the
 *   outline remains visible even with no children or body.
 * - Pre-structured content (contentType paragraph/plain/code) is left alone;
 *   the graph only adds title chrome around it — never re-parses the body.
 */

/** Spaces per nested list level (and multi-line list-item continuation). */
export const LIST_INDENT = '  ';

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

/**
 * @typedef {object} MdNode
 * @property {string} [id]
 * @property {string} [title]
 * @property {string} [content]
 * @property {string} [titleType]
 * @property {string} [contentType]
 * @property {string} [containerType]
 * @property {boolean} [isContainer]
 * @property {MdNode[]} [children]
 */

/** True when this node is a structured list container (ul/ol). */
export function isListContainer(node) {
  if (!node || !node.isContainer) return false;
  const t = normalizeContainerType(node.containerType);
  return t === 'ul' || t === 'ol';
}

/**
 * Emit the title / block-starter line(s) for one node.
 * @param {MdNode} node
 * @returns {string}
 */
export function emitTitleMarkdown(node) {
  const titleType = normalizeTitleType(node?.titleType);
  const trimmed = String(node?.title ?? '').trim();

  if (titleType === 'hr') {
    return '---';
  }

  if (!trimmed) return '';

  if (titleType === 'blockquote') {
    return `> ${trimmed}`;
  }

  if (titleType === 'plain') {
    return trimmed;
  }

  const level = Number(titleType.slice(1));
  if (level >= 1 && level <= 6) {
    return `${'#'.repeat(level)} ${trimmed}`;
  }

  return trimmed;
}

/**
 * Leaf body by contentType (simple mode for ul/ol).
 * @param {MdNode} node
 * @returns {string}
 */
export function emitContentMarkdown(node) {
  const contentType = normalizeContentType(node?.contentType);
  const raw = String(node?.content ?? '');
  if (!raw.trim()) return '';

  if (contentType === 'paragraph' || contentType === 'plain') {
    return raw.replace(/\s+$/u, '');
  }

  if (contentType === 'ul') {
    return leafListFromLines(raw, 'ul');
  }

  if (contentType === 'ol') {
    return leafListFromLines(raw, 'ol');
  }

  if (contentType === 'code') {
    const body = raw.replace(/^\n+|\n+$/g, '');
    if (!body) return '';
    return '```\n' + body + '\n```';
  }

  return raw.replace(/\s+$/u, '');
}

/**
 * Simple (leaf) list: each non-empty line → one item.
 * Blank lines (e.g. trailing `\n` right after Enter) are skipped so Document
 * View does not flash empty bullets while the user is still on the new line.
 * Shared markers with container path so outputs stay isomorphic.
 * @param {string} raw
 * @param {'ul'|'ol'} listType
 * @param {number} [depth]
 * @returns {string}
 */
export function leafListFromLines(raw, listType, depth = 0) {
  const pad = LIST_INDENT.repeat(depth);
  const lines = [];
  let n = 0;
  for (const line of String(raw).split('\n')) {
    const t = line.trim();
    if (!t) continue;
    n += 1;
    const marker = listType === 'ol' ? `${n}. ` : '- ';
    lines.push(`${pad}${marker}${t}`);
  }
  return lines.join('\n');
}

/**
 * One node as a top-level (non-list-container) fragment: title + leaf content.
 * Does not walk children (forest walker handles that).
 * @param {MdNode} node
 * @returns {string}
 */
export function nodeToMarkdown(node) {
  if (!node) return '';
  if (isListContainer(node)) {
    return emitListContainerBlock(node, 0);
  }
  const titlePart = emitTitleMarkdown(node);
  const contentPart = emitContentMarkdown(node);
  if (titlePart && contentPart) return `${titlePart}\n${contentPart}`;
  return titlePart || contentPart || '';
}

/**
 * List container block: optional title, then list from children.
 * @param {MdNode} node
 * @param {number} depth
 * @returns {string}
 */
export function emitListContainerBlock(node, depth) {
  const titlePart = depth === 0 ? emitTitleMarkdown(node) : '';
  const listPart = emitListFromChildren(node, depth);
  if (titlePart && listPart) return `${titlePart}\n${listPart}`;
  return titlePart || listPart || '';
}

/**
 * Emit list items from a list container’s direct children at `depth`.
 * @param {MdNode} container
 * @param {number} depth
 * @returns {string}
 */
export function emitListFromChildren(container, depth) {
  const listType = normalizeContainerType(container?.containerType);
  if (listType !== 'ul' && listType !== 'ol') return '';

  const kids = Array.isArray(container.children) ? container.children : [];
  const parts = [];
  let index = 0;

  for (const child of kids) {
    if (!child) continue;
    index += 1;
    const item = emitListItem(child, listType, index, depth);
    if (item) parts.push(item);
  }

  return parts.join('\n');
}

/**
 * One list item at `depth` (0 = top-level list).
 * @param {MdNode} child
 * @param {'ul'|'ol'} parentListType
 * @param {number} index 1-based among siblings
 * @param {number} depth
 * @returns {string}
 */
function emitListItem(child, parentListType, index, depth) {
  const pad = LIST_INDENT.repeat(depth);
  const marker = parentListType === 'ol' ? `${index}. ` : '- ';

  // Nested list container → one item whose body is the nested list
  if (isListContainer(child)) {
    const label = listItemLabel(child);
    const nested = emitListFromChildren(child, depth + 1);
    if (!label && !nested) return '';
    if (label && nested) {
      return `${pad}${marker}${label}\n${nested}`;
    }
    if (label) {
      return `${pad}${marker}${label}`;
    }
    // Nested list only — empty marker line, then indented nested items
    return `${pad}${marker.trimEnd()}\n${nested}`;
  }

  // Leaf (or generic container): one item from body text
  const body = listItemBody(child);
  if (!body) {
    // Generic container with only children: emit children as nested blocks? skip empty.
    if (
      child.isContainer &&
      Array.isArray(child.children) &&
      child.children.length > 0
    ) {
      // Not a list container — treat child nodes as continuations isn't defined;
      // fall through empty (no junk).
      return '';
    }
    return '';
  }

  return formatListItemLines(body, pad, marker);
}

/**
 * Optional short label for a nested list container (title preferred, else first content line).
 * @param {MdNode} node
 */
function listItemLabel(node) {
  const title = String(node?.title ?? '').trim();
  if (title) return title;
  const content = String(node?.content ?? '');
  for (const line of content.split('\n')) {
    const t = line.trim();
    if (t) return t;
  }
  return '';
}

/**
 * Body text for a leaf list item.
 * Uses content as-is (not re-split by contentType — parent list owns structure).
 * Falls back to title when content is empty.
 * @param {MdNode} node
 */
function listItemBody(node) {
  const content = String(node?.content ?? '').replace(/\s+$/u, '');
  if (content.trim()) return content;
  const title = String(node?.title ?? '').trim();
  return title;
}

/**
 * `- first` + indented continuations for multi-line item bodies.
 * @param {string} body
 * @param {string} pad
 * @param {string} marker
 */
function formatListItemLines(body, pad, marker) {
  const lines = String(body).split('\n');
  // Drop leading/trailing empty lines only; keep internal blanks as empty continuations
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length === 0) return '';

  // First line: trim start so marker aligns; keep interior of later lines
  const firstLine = lines[0].trimStart().replace(/\s+$/u, '');
  const out = [`${pad}${marker}${firstLine}`];
  const contPad = pad + LIST_INDENT;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      out.push('');
      continue;
    }
    // Preserve interior text; only strip one trailing CR-style junk
    out.push(contPad + line.replace(/\s+$/u, ''));
  }
  return out.join('\n');
}

/**
 * Forest of roots → full Markdown document.
 * List containers consume their children; other nodes emit then walk children.
 *
 * @param {MdNode[]} roots
 * @returns {string}
 */
export function assembleMarkdown(roots) {
  if (!roots || roots.length === 0) return '';
  const blocks = collectBlocks(roots);
  if (blocks.length === 0) return '';
  let out = blocks.join('\n\n');
  out = out.replace(/\n{3,}/g, '\n\n');
  out = out.replace(/^\n+|\n+$/g, '');
  return out;
}

/**
 * @param {MdNode[]} nodes
 * @returns {string[]}
 */
function collectBlocks(nodes) {
  const blocks = [];
  for (const node of nodes) {
    if (!node) continue;
    if (isListContainer(node)) {
      const block = emitListContainerBlock(node, 0);
      if (block) blocks.push(block);
      // Children fully consumed by the list
      continue;
    }
    const block = nodeToMarkdown(node);
    if (block) blocks.push(block);
    if (Array.isArray(node.children) && node.children.length > 0) {
      blocks.push(...collectBlocks(node.children));
    }
  }
  return blocks;
}

/**
 * Translator entry for the shared assembler.
 * Accepts a forest (from buildAssemblyTree) or a flat list (no children).
 *
 * @param {MdNode[]} itemsOrRoots
 * @returns {string}
 */
export function translateMarkdown(itemsOrRoots) {
  return assembleMarkdown(itemsOrRoots);
}
