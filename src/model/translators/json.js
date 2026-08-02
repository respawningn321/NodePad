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
 *
 * Head.settings.jsonLayout: 'pretty' | 'compact' (global for that Head).
 * - Sibling / root entries are always one node per line.
 * - pretty  — each object/array node expands multi-line with indentation
 * - compact — each object/array node is a single line (children folded inline)
 */

/**
 * Escape a string for use as a JSON object key (always double-quoted).
 * @param {string} title
 */
export function jsonKey(title) {
  return JSON.stringify(String(title ?? ''));
}

/**
 * Normalize layout option.
 * @param {string|undefined|null} layout
 * @returns {'pretty'|'compact'}
 */
export function normalizeJsonLayout(layout) {
  const t = (layout || 'pretty').toString().toLowerCase().trim();
  return t === 'compact' ? 'compact' : 'pretty';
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
 * @property {'pretty'|'compact'} [layout] Head-level layout (default pretty)
 */

/**
 * Translate a forest of assembly tree roots to JSON-like text.
 * Roots are wrapped in a top-level object — always multi-line, one entry per node.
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
  const compact = normalizeJsonLayout(options.layout) === 'compact';
  const ctx = { unit, compact };

  // Root document: always one node per line (never collapse whole doc to one line)
  const body = emitObjectEntries(roots, 1, ctx, /* inline */ false);
  if (!body) return '{\n}';
  return `{\n${body}\n}`;
}

/**
 * Emit object entries (key: value).
 * @param {JsonAssemblyNode[]} nodes
 * @param {number} depth indent depth when multi-line
 * @param {{ unit: string, compact: boolean }} ctx
 * @param {boolean} inline true → single-line join (inside compact {} / [])
 */
function emitObjectEntries(nodes, depth, ctx, inline) {
  if (!nodes || nodes.length === 0) return '';
  const parts = [];
  for (const node of nodes) {
    if (!node) continue;
    const key = jsonKey(node.title);
    const value = emitValue(node, depth, ctx);
    if (inline) {
      parts.push(`${key}: ${value}`);
    } else {
      const pad = ctx.unit.repeat(depth);
      parts.push(`${pad}${key}: ${value}`);
    }
  }
  return parts.join(inline ? ', ' : ',\n');
}

/**
 * Emit array elements.
 * @param {JsonAssemblyNode[]} nodes
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 * @param {boolean} inline
 */
function emitArrayElements(nodes, depth, ctx, inline) {
  if (!nodes || nodes.length === 0) return '';
  const parts = [];
  for (const node of nodes) {
    if (!node) continue;
    const value = emitValue(node, depth, ctx);
    if (inline) {
      parts.push(value);
    } else {
      const pad = ctx.unit.repeat(depth);
      parts.push(`${pad}${value}`);
    }
  }
  return parts.join(inline ? ', ' : ',\n');
}

/**
 * Value side of a key:value (or array element).
 * Free-form content is left alone; only structural wrappers are added.
 *
 * @param {JsonAssemblyNode} node
 * @param {number} depth depth of the key line / element line
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitValue(node, depth, ctx) {
  const isArray = !!node.jsonIsArray;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  // Regular (non-container) node
  if (!isContainer) {
    if (isArray) {
      return emitScalarArray(content, depth, ctx);
    }
    // Scalar free-form value — content as-is (may be multi-line)
    return content;
  }

  // Container: object or array wrap around content + children
  return emitBracketBlock(content, kids, depth, ctx, isArray);
}

/**
 * Regular node with jsonIsArray: `"key": [ value ]` where value is free-form.
 * Compact → one line; pretty → multi-line when wrapping.
 */
function emitScalarArray(content, depth, ctx) {
  if (!content) return '[]';
  if (ctx.compact) {
    // One line for this array node; free-form body left as-is
    return `[ ${content} ]`;
  }
  const padInner = ctx.unit.repeat(depth + 1);
  const padClose = ctx.unit.repeat(depth);
  if (!content.includes('\n')) {
    return `[\n${padInner}${content}\n${padClose}]`;
  }
  // Multi-line free-form: wrap only; do not re-indent body lines
  return `[\n${content}\n${padClose}]`;
}

/**
 * Emit { … } or [ … ] for containers.
 *
 * compact → entire node on one line (children folded inline)
 * pretty  → multi-line with indented children (one child node per line)
 *
 * Free-form content is left as-is (not re-parsed).
 *
 * @param {string} content
 * @param {JsonAssemblyNode[]} kids
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 * @param {boolean} asArray
 */
function emitBracketBlock(content, kids, depth, ctx, asArray) {
  const open = asArray ? '[' : '{';
  const close = asArray ? ']' : '}';
  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;

  if (!hasContent && !hasKids) {
    return `${open}${close}`;
  }

  // Compact: one line per structural node
  if (ctx.compact) {
    const parts = [];
    if (hasContent) parts.push(content);
    if (hasKids) {
      const childBlock = asArray
        ? emitArrayElements(kids, depth + 1, ctx, /* inline */ true)
        : emitObjectEntries(kids, depth + 1, ctx, /* inline */ true);
      if (childBlock) parts.push(childBlock);
    }
    if (parts.length === 0) return `${open}${close}`;
    return `${open} ${parts.join(', ')} ${close}`;
  }

  // Pretty: multi-line node with one child entry per line
  const innerDepth = depth + 1;
  const padClose = ctx.unit.repeat(depth);
  const lines = [open];

  if (hasContent) {
    for (const line of content.split('\n')) {
      lines.push(line);
    }
  }

  if (hasKids) {
    const childBlock = asArray
      ? emitArrayElements(kids, innerDepth, ctx, /* inline */ false)
      : emitObjectEntries(kids, innerDepth, ctx, /* inline */ false);
    if (childBlock) lines.push(childBlock);
  }

  lines.push(padClose + close);
  return lines.join('\n');
}
