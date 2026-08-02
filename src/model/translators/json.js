/**
 * JSON translator
 *
 * Emits graph structure as JSON-like text around free-form node content.
 * Never re-parses or “fixes” free-form content the user typed inside a node.
 *
 * Rules (Product Spec §5.2):
 * - Regular node → "title": value
 * - Container → "title": { …children… } (or [ … ] when jsonIsArray)
 * - Assembler injects braces, commas, and indentation
 * - Empty container → "title": {} or "title": []
 *
 * node.settings.jsonIsArray swaps object {} ↔ array [] (any node/container).
 */

/**
 * Escape a string for use as a JSON object key (always double-quoted).
 * @param {string} title
 */
export function jsonKey(title) {
  return JSON.stringify(String(title ?? ''));
}

/**
 * @typedef {object} JsonAssemblyNode
 * @property {string} id
 * @property {string} [title]
 * @property {string} [content]
 * @property {boolean} [isContainer]
 * @property {boolean} [jsonIsArray]
 * @property {JsonAssemblyNode[]} [children]
 */

/**
 * @typedef {object} JsonTranslateOptions
 * @property {number} [indentSize] spaces per level (default 2)
 */

/**
 * Translate a forest of assembly tree roots to JSON-like text.
 * Roots are wrapped in a top-level object.
 *
 * @param {JsonAssemblyNode[]} roots
 * @param {JsonTranslateOptions} [options]
 * @returns {string}
 */
export function translateJson(roots, options = {}) {
  if (!roots || roots.length === 0) return '';

  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);

  const body = emitObjectEntries(roots, 1, unit);
  if (!body) return '{\n}';
  return `{\n${body}\n}`;
}

/**
 * Emit comma-separated object entries (key: value) at the given depth.
 * @param {JsonAssemblyNode[]} nodes
 * @param {number} depth
 * @param {string} unit
 */
function emitObjectEntries(nodes, depth, unit) {
  if (!nodes || nodes.length === 0) return '';
  const pad = unit.repeat(depth);
  const parts = [];
  for (const node of nodes) {
    if (!node) continue;
    parts.push(`${pad}${jsonKey(node.title)}: ${emitValue(node, depth, unit)}`);
  }
  return parts.join(',\n');
}

/**
 * Emit comma-separated array elements at the given depth.
 * @param {JsonAssemblyNode[]} nodes
 * @param {number} depth
 * @param {string} unit
 */
function emitArrayElements(nodes, depth, unit) {
  if (!nodes || nodes.length === 0) return '';
  const pad = unit.repeat(depth);
  const parts = [];
  for (const node of nodes) {
    if (!node) continue;
    parts.push(`${pad}${emitValue(node, depth, unit)}`);
  }
  return parts.join(',\n');
}

/**
 * Value side of a key:value (or array element).
 * Free-form content is left alone; only structural wrappers are added.
 *
 * @param {JsonAssemblyNode} node
 * @param {number} depth depth of the key line / element line
 * @param {string} unit
 */
function emitValue(node, depth, unit) {
  const isArray = !!node.jsonIsArray;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  // Regular (non-container) node
  if (!isContainer) {
    if (isArray) {
      // Wrap free-form value as a single array element (structure only)
      return emitScalarArray(content, depth, unit);
    }
    // Scalar free-form value — content as-is (may be multi-line)
    return content;
  }

  // Container: object or array wrap around content + children
  if (isArray) {
    return emitBracketBlock(content, kids, depth, unit, true);
  }
  return emitBracketBlock(content, kids, depth, unit, false);
}

/**
 * Regular node with jsonIsArray: `"key": [ value ]` where value is free-form.
 * Single-line content sits on an indented element line; multi-line content
 * is left verbatim after the opening bracket (no rewrite of user whitespace).
 */
function emitScalarArray(content, depth, unit) {
  const padInner = unit.repeat(depth + 1);
  const padClose = unit.repeat(depth);
  if (!content) return '[]';
  if (!content.includes('\n')) {
    return `[\n${padInner}${content}\n${padClose}]`;
  }
  // Multi-line free-form: wrap only; do not re-indent body lines
  return `[\n${content}\n${padClose}]`;
}

/**
 * Emit { … } or [ … ] block for containers.
 * Free-form content (if any) is placed first inside the block, then children.
 * Content is emitted verbatim — no indent prefix and no trailing commas added
 * to user text (assembler only wraps structure around it).
 *
 * @param {string} content
 * @param {JsonAssemblyNode[]} kids
 * @param {number} depth depth of the opening line's key/element
 * @param {string} unit
 * @param {boolean} asArray
 */
function emitBracketBlock(content, kids, depth, unit, asArray) {
  const open = asArray ? '[' : '{';
  const close = asArray ? ']' : '}';
  const innerDepth = depth + 1;
  const padClose = unit.repeat(depth);

  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;

  if (!hasContent && !hasKids) {
    return `${open}${close}`;
  }

  const lines = [open];

  if (hasContent) {
    // Verbatim free-form body — do not re-indent or mutate user text
    for (const line of content.split('\n')) {
      lines.push(line);
    }
  }

  if (hasKids) {
    const childBlock = asArray
      ? emitArrayElements(kids, innerDepth, unit)
      : emitObjectEntries(kids, innerDepth, unit);
    if (childBlock) {
      // Structural children after free-form body; no comma grafted onto content
      lines.push(childBlock);
    }
  }

  lines.push(padClose + close);
  return lines.join('\n');
}
