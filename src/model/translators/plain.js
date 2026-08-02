/**
 * Plain Text translator
 *
 * Emits node content as-is with hierarchy indent. Never re-parses or mutates
 * free-form content the user typed inside a node.
 *
 * Head settings (via options):
 * - spacing: 'single' | 'double' — gap between nodes
 * - indentSize: spaces per indent level (default 2)
 */

/**
 * Prefix each non-empty line with `depth` indent units.
 * Empty lines stay empty so double-spacing still reads cleanly.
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
 * @typedef {object} PlainAssemblyItem
 * @property {string} id
 * @property {string} [title]
 * @property {string} [content]
 * @property {number} indentDepth
 */

/**
 * @typedef {object} PlainTranslateOptions
 * @property {boolean} [showTitles]
 * @property {'single'|'double'} [spacing]
 * @property {number} [indentSize] spaces per hierarchy level (default 2)
 */

/**
 * Translate ordered assembly items to plain text.
 * Items must already exclude Heads; content is used verbatim.
 *
 * @param {PlainAssemblyItem[]} items
 * @param {PlainTranslateOptions} [options]
 * @returns {string}
 */
export function translatePlain(items, options = {}) {
  if (!items || items.length === 0) return '';

  const showTitles = !!options.showTitles;
  const spacing = options.spacing === 'single' ? 'single' : 'double';
  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);

  const parts = [];

  for (const item of items) {
    if (!item) continue;
    const depth = item.indentDepth || 0;

    if (showTitles && item.title) {
      parts.push(indentText(`// ${item.title}`, depth, unit));
    }

    // Content as-is — never re-parse or “fix”
    parts.push(indentText(item.content || '', depth, unit));
  }

  const joiner = spacing === 'single' ? '\n' : '\n\n';
  return parts.join(joiner);
}
