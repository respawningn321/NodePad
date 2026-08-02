/**
 * Markdown translator
 *
 * Pure assembly from an ordered list of nodes. Never re-parses free-form
 * content beyond the structural wrappers for titleType / contentType.
 *
 * Each node has two independent fields:
 * - titleType: h1–h6 | blockquote | hr | plain  (default h1)
 * - contentType: paragraph | ul | ol | code | plain  (default paragraph)
 *
 * Changing one never forces a change on the other.
 */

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

export const DEFAULT_TITLE_TYPE = 'h1';
export const DEFAULT_CONTENT_TYPE = 'paragraph';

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
 * @typedef {object} MdNode
 * @property {string} [title]
 * @property {string} [content]
 * @property {string} [titleType]
 * @property {string} [contentType]
 */

/**
 * Emit the title / block-starter line(s) for one node.
 * Empty results are empty strings (caller skips useless lines).
 *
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

  // h1–h6
  const level = Number(titleType.slice(1));
  if (level >= 1 && level <= 6) {
    return `${'#'.repeat(level)} ${trimmed}`;
  }

  return trimmed;
}

/**
 * Emit the body content for one node according to contentType.
 * Free-form text is not “fixed”; list/code modes only wrap line structure.
 *
 * @param {MdNode} node
 * @returns {string}
 */
export function emitContentMarkdown(node) {
  const contentType = normalizeContentType(node?.contentType);
  const raw = String(node?.content ?? '');
  if (!raw.trim()) {
    // Empty content: code still shouldn't emit empty fences
    return '';
  }

  if (contentType === 'paragraph' || contentType === 'plain') {
    // As-is (preserve user whitespace/newlines inside)
    return raw.replace(/\s+$/u, ''); // drop trailing whitespace only
  }

  if (contentType === 'ul') {
    return linesToList(raw, line => `- ${line}`);
  }

  if (contentType === 'ol') {
    let n = 0;
    return linesToList(raw, line => {
      n += 1;
      return `${n}. ${line}`;
    });
  }

  if (contentType === 'code') {
    // Fence the entire body; do not alter interior lines
    const body = raw.replace(/^\n+|\n+$/g, '');
    if (!body) return '';
    return '```\n' + body + '\n```';
  }

  return raw.replace(/\s+$/u, '');
}

/**
 * Non-empty lines only → mapped list items, joined by single newlines.
 * @param {string} raw
 * @param {(line: string) => string} mapLine
 */
function linesToList(raw, mapLine) {
  const items = [];
  for (const line of String(raw).split('\n')) {
    const t = line.trim();
    if (!t) continue;
    items.push(mapLine(t));
  }
  return items.join('\n');
}

/**
 * One node → Markdown fragment (title block + content block).
 * @param {MdNode} node
 * @returns {string}
 */
export function nodeToMarkdown(node) {
  if (!node) return '';
  const titlePart = emitTitleMarkdown(node);
  const contentPart = emitContentMarkdown(node);
  if (titlePart && contentPart) return `${titlePart}\n${contentPart}`;
  return titlePart || contentPart || '';
}

/**
 * Ordered list of nodes → full Markdown document.
 * Nodes separated by a blank line; excess blank lines collapsed.
 *
 * @param {MdNode[]} nodes
 * @returns {string}
 */
export function assembleMarkdown(nodes) {
  if (!nodes || nodes.length === 0) return '';

  const blocks = [];
  for (const node of nodes) {
    const block = nodeToMarkdown(node);
    if (block) blocks.push(block);
  }
  if (blocks.length === 0) return '';

  // Separate nodes with a blank line, then tidy 3+ newlines → 2
  let out = blocks.join('\n\n');
  out = out.replace(/\n{3,}/g, '\n\n');
  // Trim leading/trailing blank lines on the document
  out = out.replace(/^\n+|\n+$/g, '');
  return out;
}

/**
 * Translator entry used by the shared assembler (same name as other formats).
 * Accepts flat ordered assembly items (not a tree).
 *
 * @param {MdNode[]} items
 * @returns {string}
 */
export function translateMarkdown(items) {
  return assembleMarkdown(items);
}
