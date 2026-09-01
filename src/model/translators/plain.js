/**
 * Plain Text translator
 *
 * Emits node content as-is with optional first-line indent help (ticket 3.6).
 * Never re-parses or mutates free-form content beyond an optional first-line
 * prefix when Head settings enable indent help.
 *
 * Edge cases (ticket 4.1 / 0.2.4):
 * - Leaves never emit titles (body only).
 * - Containers emit `// title` only when emitHeading is on.
 * - Pre-structured content: emitted verbatim; indent help only prefixes the
 *   first non-empty line of each paragraph — continuation lines stay alone.
 *
 * Head settings (via options):
 * - spacing: 'single' | 'double' — gap between nodes
 * - indentSize: spaces per indent level (default 2)
 * - plainIndentHelp: when true, apply Word-style first-line indent only
 *   (gated solely by Head settings — not by container depth alone)
 */

import {
  joinDocumentSegments,
  pushChrome,
  pushTitle,
  pushBody
} from '../documentSegments.js';

/**
 * Prefix each non-empty line with `depth` indent units.
 * Empty lines stay empty so double-spacing still reads cleanly.
 * Kept for callers that need every-line indent (non-plain paths / tests).
 *
 * @param {string} text
 * @param {number} depth
 * @param {string} unit indent string for one level (e.g. '  ' or '    ')
 */
export function indentText(text, depth, unit = '  ') {
  if (!depth || depth < 1) return text ?? '';
  const prefix = String(unit || '  ').repeat(depth);
  const src = text ?? '';
  if (!src) return src;
  return src
    .split('\n')
    .map(line => (line.length > 0 ? prefix + line : line))
    .join('\n');
}

/**
 * Word-style first-line indent only.
 * First non-empty line of each paragraph (paragraphs separated by blank lines)
 * gets `depth` units of indent. Continuation lines are left alone.
 * Existing whitespace in the line is not rewritten — only a prefix is added.
 *
 * @param {string} text
 * @param {number} depth
 * @param {string} unit
 */
export function firstLineIndent(text, depth, unit = '  ') {
  if (!depth || depth < 1) return text ?? '';
  const prefix = String(unit || '  ').repeat(depth);
  const src = text ?? '';
  if (!src) return src;

  const lines = src.split('\n');
  let atParagraphStart = true;
  return lines
    .map(line => {
      if (line.length === 0) {
        atParagraphStart = true;
        return line;
      }
      if (atParagraphStart) {
        atParagraphStart = false;
        return prefix + line;
      }
      return line;
    })
    .join('\n');
}

/**
 * @typedef {object} PlainAssemblyItem
 * @property {string} id
 * @property {string} [title]
 * @property {string} [content]
 * @property {boolean} [isContainer]
 * @property {boolean} [emitHeading]
 * @property {number} indentDepth
 */

/**
 * @typedef {object} PlainTranslateOptions
 * @property {'single'|'double'} [spacing]
 * @property {number} [indentSize] spaces per hierarchy level (default 2)
 * @property {boolean} [plainIndentHelp] Head-gated first-line indent (default false)
 */

/**
 * Annotated emit for ordered Plain items. Items must already exclude Heads.
 *
 * @param {PlainAssemblyItem[]} items
 * @param {PlainTranslateOptions} [options]
 * @returns {import('../documentSegments.js').DocumentSegment[]}
 */
export function emitPlain(items, options = {}) {
  if (!items || items.length === 0) return [];

  const spacing = options.spacing === 'single' ? 'single' : 'double';
  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);
  const indentHelp = !!options.plainIndentHelp;
  const joiner = spacing === 'single' ? '\n' : '\n\n';
  const FREE_NODE_FIRST_LINE_UNITS = 1;

  const out = [];
  let first = true;

  for (const item of items) {
    if (!item) continue;
    if (!first) pushChrome(out, joiner);
    first = false;

    const depth = indentHelp
      ? Math.max(FREE_NODE_FIRST_LINE_UNITS, item.indentDepth || 0)
      : 0;
    const raw = item.content || '';
    const hasHeading = !!(item.isContainer && item.emitHeading && item.title);

    if (hasHeading) {
      emitFirstLinePrefixed(out, item, `// ${item.title}`, depth, unit, {
        heading: true
      });
      if (raw) {
        pushChrome(out, '\n');
        emitFirstLinePrefixed(out, item, raw, depth, unit, { heading: false });
      } else {
        pushBody(out, item, { text: '' });
      }
    } else {
      emitFirstLinePrefixed(out, item, raw, depth, unit, { heading: false });
    }
  }

  return out;
}

/**
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {PlainAssemblyItem} item
 * @param {string} raw
 * @param {number} depth
 * @param {string} unit
 * @param {{ heading: boolean }} opts
 */
function emitFirstLinePrefixed(out, item, raw, depth, unit, opts) {
  const src = raw ?? '';
  if (!depth || depth < 1) {
    if (opts.heading) {
      pushChrome(out, '// ');
      pushTitle(out, item);
    } else {
      pushBody(out, item, { text: src });
    }
    return;
  }

  const prefix = String(unit || '  ').repeat(depth);
  if (!src) {
    if (opts.heading) {
      pushChrome(out, prefix);
      pushChrome(out, '// ');
      pushTitle(out, item);
    } else {
      pushBody(out, item, { text: '' });
    }
    return;
  }

  const lines = src.split('\n');
  let atParagraphStart = true;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isLast = i === lines.length - 1;
    if (line.length === 0) {
      if (!isLast) pushChrome(out, '\n');
      atParagraphStart = true;
      continue;
    }
    if (atParagraphStart) {
      pushChrome(out, prefix);
      atParagraphStart = false;
    }
    if (opts.heading) {
      // Heading string is `// ${title}` — first line starts with `// `.
      if (line.startsWith('// ')) {
        pushChrome(out, '// ');
        pushTitle(out, item, { text: line.slice(3) });
      } else {
        pushChrome(out, line);
      }
    } else {
      pushBody(out, item, { text: line });
    }
    if (!isLast) pushChrome(out, '\n');
  }
}

/**
 * Translate ordered assembly items to plain text.
 * Items must already exclude Heads; content is used verbatim aside from
 * optional first-line indent when plainIndentHelp is enabled.
 *
 * @param {PlainAssemblyItem[]} items
 * @param {PlainTranslateOptions} [options]
 * @returns {string}
 */
export function translatePlain(items, options = {}) {
  return joinDocumentSegments(emitPlain(items, options));
}
