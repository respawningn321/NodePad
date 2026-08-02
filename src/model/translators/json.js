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
 * Head.settings.jsonLayout: 'pretty' | 'compact' (global for that Head).
 *   - pretty  — multi-line objects/arrays with indentation (default)
 *   - compact — single-line objects/arrays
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
  const compact = normalizeJsonLayout(options.layout) === 'compact';
  const ctx = { unit, compact };

  const body = emitObjectEntries(roots, 1, ctx);
  if (!body) return compact ? '{}' : '{\n}';
  if (compact) return `{ ${body} }`;
  return `{\n${body}\n}`;
}

/**
 * Emit comma-separated object entries (key: value) at the given depth.
 * @param {JsonAssemblyNode[]} nodes
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitObjectEntries(nodes, depth, ctx) {
  if (!nodes || nodes.length === 0) return '';
  const parts = [];
  for (const node of nodes) {
    if (!node) continue;
    const key = jsonKey(node.title);
    const value = emitValue(node, depth, ctx);
    if (ctx.compact) {
      parts.push(`${key}: ${value}`);
    } else {
      const pad = ctx.unit.repeat(depth);
      parts.push(`${pad}${key}: ${value}`);
    }
  }
  return parts.join(ctx.compact ? ', ' : ',\n');
}

/**
 * Emit comma-separated array elements at the given depth.
 * @param {JsonAssemblyNode[]} nodes
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitArrayElements(nodes, depth, ctx) {
  if (!nodes || nodes.length === 0) return '';
  const parts = [];
  for (const node of nodes) {
    if (!node) continue;
    const value = emitValue(node, depth, ctx);
    if (ctx.compact) {
      parts.push(value);
    } else {
      const pad = ctx.unit.repeat(depth);
      parts.push(`${pad}${value}`);
    }
  }
  return parts.join(ctx.compact ? ', ' : ',\n');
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
 */
function emitScalarArray(content, depth, ctx) {
  if (!content) return '[]';
  if (ctx.compact) {
    // Structural single-line wrap; free-form body left as-is (may contain newlines)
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
 * Emit { … } or [ … ] block for containers.
 * Free-form content (if any) is placed first inside the block, then children.
 * Content is emitted verbatim in pretty mode — no indent prefix and no trailing
 * commas added to user text.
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

  if (ctx.compact) {
    return emitBracketBlockCompact(content, kids, depth, ctx, asArray);
  }

  const innerDepth = depth + 1;
  const padClose = ctx.unit.repeat(depth);
  const lines = [open];

  if (hasContent) {
    // Verbatim free-form body — do not re-indent or mutate user text
    for (const line of content.split('\n')) {
      lines.push(line);
    }
  }

  if (hasKids) {
    const childBlock = asArray
      ? emitArrayElements(kids, innerDepth, ctx)
      : emitObjectEntries(kids, innerDepth, ctx);
    if (childBlock) {
      lines.push(childBlock);
    }
  }

  lines.push(padClose + close);
  return lines.join('\n');
}

/**
 * Compact: single-line structural wrappers (keys, braces, commas, children).
 * Free-form content is left as-is (including any newlines the user typed).
 */
function emitBracketBlockCompact(content, kids, depth, ctx, asArray) {
  const open = asArray ? '[' : '{';
  const close = asArray ? ']' : '}';
  const parts = [];

  if (content.length > 0) {
    parts.push(content);
  }

  if (kids && kids.length > 0) {
    const childBlock = asArray
      ? emitArrayElements(kids, depth + 1, ctx)
      : emitObjectEntries(kids, depth + 1, ctx);
    if (childBlock) parts.push(childBlock);
  }

  if (parts.length === 0) return `${open}${close}`;
  return `${open} ${parts.join(', ')} ${close}`;
}
