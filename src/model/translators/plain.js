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
 * Translate ordered assembly items to plain text.
 * Items must already exclude Heads; content is used verbatim aside from
 * optional first-line indent when plainIndentHelp is enabled.
 *
 * @param {PlainAssemblyItem[]} items
 * @param {PlainTranslateOptions} [options]
 * @returns {string}
 */
export function translatePlain(items, options = {}) {
  if (!items || items.length === 0) return '';

  const spacing = options.spacing === 'single' ? 'single' : 'double';
  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);
  const indentHelp = !!options.plainIndentHelp;

  const parts = [];

  for (const item of items) {
    if (!item) continue;
    // Head-gated first-line help applies even at hierarchy depth 0 (free nodes).
    // Free nodes get one indent unit; nested nodes keep hierarchy depth.
    const FREE_NODE_FIRST_LINE_UNITS = 1;
    const depth = indentHelp
      ? Math.max(FREE_NODE_FIRST_LINE_UNITS, item.indentDepth || 0)
      : 0;

    const raw = item.content || '';
    const heading =
      item.isContainer && item.emitHeading && item.title
        ? `// ${item.title}`
        : '';
    const body = indentHelp ? firstLineIndent(raw, depth, unit) : raw;
    if (heading) {
      const headingText = indentHelp
        ? firstLineIndent(heading, depth, unit)
        : heading;
      parts.push(raw ? `${headingText}\n${body}` : headingText);
    } else {
      // Empty body still occupies a spacing slot (same as heading-off before).
      parts.push(body);
    }
  }

  const joiner = spacing === 'single' ? '\n' : '\n\n';
  return parts.join(joiner);
}
