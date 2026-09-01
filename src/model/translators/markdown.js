/**
 * Markdown translator
 *
 * Dual-path lists (isomorphic output):
 * - Leaf: contentType ul/ol → split content by non-empty lines, prefix each.
 * - Container: containerType ul/ol → each direct child is one list item;
 *   child list-containers nest with consistent indentation.
 *
 * Structure field normalizers and Dual-path line-split live in documentStructure.
 * This module only emits Markdown text from the assembly shape.
 *
 * Edge cases (ticket 4.1):
 * - Empty containers still emit title chrome (heading / list title) so the
 *   outline remains visible even with no children or body.
 * - Pre-structured content (contentType paragraph/plain/code) is left alone;
 *   the graph only adds title chrome around it — never re-parses the body.
 */

import {
  TITLE_TYPES,
  CONTENT_TYPES,
  CONTAINER_TYPES,
  DEFAULT_TITLE_TYPE,
  DEFAULT_CONTENT_TYPE,
  DEFAULT_CONTAINER_TYPE,
  normalizeTitleType,
  normalizeContentType,
  normalizeContainerType,
  isListContainer,
  splitNonEmptyLines
} from '../documentStructure.js';
import {
  joinDocumentSegments,
  pushChrome,
  pushTitle,
  pushBody
} from '../documentSegments.js';

// Re-export structure constants/normalizers for existing markdown.js importers
export {
  TITLE_TYPES,
  CONTENT_TYPES,
  CONTAINER_TYPES,
  DEFAULT_TITLE_TYPE,
  DEFAULT_CONTENT_TYPE,
  DEFAULT_CONTAINER_TYPE,
  normalizeTitleType,
  normalizeContentType,
  normalizeContainerType,
  isListContainer
};

/** Spaces per nested list level (and multi-line list-item continuation). */
export const LIST_INDENT = '  ';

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

/**
 * Emit the title / block-starter line(s) for one node.
 * @param {MdNode} node
 * @returns {string}
 */
export function emitTitleMarkdown(node) {
  const out = [];
  emitTitleSeg(out, node);
  return joinDocumentSegments(out);
}

/**
 * Leaf body by contentType (simple mode for ul/ol).
 * @param {MdNode} node
 * @returns {string}
 */
export function emitContentMarkdown(node) {
  const out = [];
  emitContentSeg(out, node);
  return joinDocumentSegments(out);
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
  const out = [];
  emitLeafListSeg(out, { id: 'leaf', content: raw }, listType, depth);
  return joinDocumentSegments(out);
}

/**
 * One node as a top-level (non-list-container) fragment: title + leaf content.
 * Does not walk children (forest walker handles that).
 * @param {MdNode} node
 * @returns {string}
 */
export function nodeToMarkdown(node) {
  const out = [];
  emitNodeMarkdownSeg(out, node);
  return joinDocumentSegments(out);
}

/**
 * List container block: optional title, then list from children.
 * @param {MdNode} node
 * @param {number} depth
 * @returns {string}
 */
export function emitListContainerBlock(node, depth) {
  const out = [];
  emitListContainerBlockSeg(out, node, depth);
  return joinDocumentSegments(out);
}

/**
 * Emit list items from a list container’s direct children at `depth`.
 * @param {MdNode} container
 * @param {number} depth
 * @returns {string}
 */
export function emitListFromChildren(container, depth) {
  const out = [];
  emitListFromChildrenSeg(out, container, depth);
  return joinDocumentSegments(out);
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
 * Title chrome + writable title for one node.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {MdNode} node
 */
function emitTitleSeg(out, node) {
  const titleType = normalizeTitleType(node?.titleType);
  const raw = String(node?.title ?? '');
  const trimmed = raw.trim();

  if (titleType === 'hr') {
    pushChrome(out, '---');
    return;
  }
  if (!trimmed) {
    pushTitle(out, node, { text: '' });
    return;
  }
  if (titleType === 'blockquote') {
    pushChrome(out, '> ');
    pushTitle(out, node, { text: trimmed });
    return;
  }
  if (titleType === 'plain') {
    pushTitle(out, node, { text: trimmed });
    return;
  }
  const level = Number(titleType.slice(1));
  if (level >= 1 && level <= 6) {
    pushChrome(out, `${'#'.repeat(level)} `);
    pushTitle(out, node, { text: trimmed });
    return;
  }
  pushTitle(out, node, { text: trimmed });
}

/**
 * Body chrome + writable body for a non-list-container node.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {MdNode} node
 */
function emitContentSeg(out, node) {
  const contentType = normalizeContentType(node?.contentType);
  const raw = String(node?.content ?? '');
  if (!raw.trim()) {
    pushBody(out, node, { text: '' });
    return;
  }

  if (contentType === 'paragraph' || contentType === 'plain') {
    pushBody(out, node, { text: raw.replace(/\s+$/u, '') });
    return;
  }

  if (contentType === 'ul' || contentType === 'ol') {
    emitLeafListSeg(out, node, raw, contentType, 0);
    return;
  }

  if (contentType === 'code') {
    const body = raw.replace(/^\n+|\n+$/g, '');
    if (!body) {
      pushBody(out, node, { text: '' });
      return;
    }
    pushChrome(out, '```\n');
    pushBody(out, node, { text: body });
    pushChrome(out, '\n```');
    return;
  }

  pushBody(out, node, { text: raw.replace(/\s+$/u, '') });
}

function emitLeafListSeg(out, node, raw, listType, depth) {
  const pad = LIST_INDENT.repeat(depth);
  let n = 0;
  let first = true;
  for (const t of splitNonEmptyLines(raw)) {
    n += 1;
    if (!first) pushChrome(out, '\n');
    first = false;
    const marker = listType === 'ol' ? `${n}. ` : '- ';
    pushChrome(out, `${pad}${marker}`);
    pushBody(out, node, { text: t });
  }
}

function emitNodeMarkdownSeg(out, node) {
  if (!node) return;
  if (isListContainer(node)) {
    emitListContainerBlockSeg(out, node, 0);
    return;
  }
  const before = out.length;
  emitTitleSeg(out, node);
  const hadTitle = joinDocumentSegments(out.slice(before)) !== '';
  const contentOut = [];
  emitContentSeg(contentOut, node);
  const contentText = joinDocumentSegments(contentOut);
  if (hadTitle && contentText) {
    pushChrome(out, '\n');
    out.push(...contentOut);
    return;
  }
  if (hadTitle) {
    // Empty body still a writable slot; do not add a newline that assemble omits.
    if (contentOut.some(s => s.kind === 'body')) out.push(...contentOut);
    return;
  }
  out.push(...contentOut);
}

function emitListContainerBlockSeg(out, node, depth) {
  const titleOut = [];
  if (depth === 0) emitTitleSeg(titleOut, node);
  const titleText = joinDocumentSegments(titleOut);
  const listOut = [];
  emitListFromChildrenSeg(listOut, node, depth);
  const listText = joinDocumentSegments(listOut);
  if (titleText && listText) {
    out.push(...titleOut);
    pushChrome(out, '\n');
    out.push(...listOut);
    return;
  }
  if (titleText) {
    out.push(...titleOut);
    return;
  }
  out.push(...listOut);
}

function emitListFromChildrenSeg(out, container, depth) {
  const listType = normalizeContainerType(container?.containerType);
  if (listType !== 'ul' && listType !== 'ol') return;
  const kids = Array.isArray(container.children) ? container.children : [];
  let index = 0;
  let first = true;
  for (const child of kids) {
    if (!child) continue;
    index += 1;
    const itemOut = [];
    emitListItemSeg(itemOut, child, listType, index, depth);
    if (!itemOut.length) continue;
    if (!first) pushChrome(out, '\n');
    first = false;
    out.push(...itemOut);
  }
}

function emitListItemSeg(out, child, parentListType, index, depth) {
  const pad = LIST_INDENT.repeat(depth);
  const marker = parentListType === 'ol' ? `${index}. ` : '- ';

  if (isListContainer(child)) {
    const label = listItemLabel(child);
    const nested = [];
    emitListFromChildrenSeg(nested, child, depth + 1);
    const nestedText = joinDocumentSegments(nested);
    if (!label && !nestedText) return;
    if (label && nestedText) {
      pushChrome(out, `${pad}${marker}`);
      if (String(child.title ?? '').trim()) pushTitle(out, child, { text: label });
      else pushBody(out, child, { text: label });
      pushChrome(out, '\n');
      out.push(...nested);
      return;
    }
    if (label) {
      pushChrome(out, `${pad}${marker}`);
      if (String(child.title ?? '').trim()) pushTitle(out, child, { text: label });
      else pushBody(out, child, { text: label });
      return;
    }
    pushChrome(out, `${pad}${marker.trimEnd()}\n`);
    out.push(...nested);
    return;
  }

  const body = listItemBody(child);
  if (!body) return;
  emitFormatListItemLines(out, child, body, pad, marker);
}

function emitFormatListItemLines(out, node, body, pad, marker) {
  const lines = String(body).split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length === 0) return;

  const firstLine = lines[0].trimStart().replace(/\s+$/u, '');
  pushChrome(out, `${pad}${marker}`);
  pushBody(out, node, { text: firstLine });
  const contPad = pad + LIST_INDENT;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    pushChrome(out, '\n');
    if (!line.trim()) continue;
    pushChrome(out, contPad);
    pushBody(out, node, { text: line.replace(/\s+$/u, '') });
  }
}

/**
 * Forest of roots → full Markdown document.
 * List containers consume their children; other nodes emit then walk children.
 *
 * @param {MdNode[]} roots
 * @returns {string}
 */
export function assembleMarkdown(roots) {
  return joinDocumentSegments(emitMarkdown(roots));
}

/**
 * Annotated emit for a Markdown forest.
 * @param {MdNode[]} roots
 * @returns {import('../documentSegments.js').DocumentSegment[]}
 */
export function emitMarkdown(roots) {
  if (!roots || roots.length === 0) return [];
  const out = [];
  emitMarkdownBlocks(out, roots);
  return out;
}

/**
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {MdNode[]} nodes
 */
function emitMarkdownBlocks(out, nodes) {
  if (!nodes || nodes.length === 0) return;
  let first = true;
  const flushGap = () => {
    if (!first) pushChrome(out, '\n\n');
    first = false;
  };
  for (const node of nodes) {
    if (!node) continue;
    if (isListContainer(node)) {
      const inner = [];
      emitListContainerBlockSeg(inner, node, 0);
      if (joinDocumentSegments(inner)) {
        flushGap();
        out.push(...inner);
      }
      continue;
    }
    const inner = [];
    emitNodeMarkdownSeg(inner, node);
    if (joinDocumentSegments(inner)) {
      flushGap();
      out.push(...inner);
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childOut = [];
      emitMarkdownBlocks(childOut, node.children);
      if (childOut.length) {
        flushGap();
        out.push(...childOut);
      }
    }
  }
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
