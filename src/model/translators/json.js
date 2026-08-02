/**
 * JSON translator
 *
 * Emits graph structure as JSON-like text around free-form node content.
 * Never re-parses or “fixes” free-form content the user typed inside a node
 * (no type coercion / auto-quoting). Structural helpers may insert commas
 * and brackets around free-form pieces.
 *
 * Rules (Product Spec §5.2 + dual-path tickets 3.7 / 3.8):
 * - Regular node → "title": value (object leaf dual-path)
 * - Multi-line object values: smart commas between non-empty lines
 * - Container → "title": { …children… } (or [ … ] when jsonIsArray)
 * - Array leaf (jsonIsArray): each non-empty content line is one element
 * - Array container: each non-empty child is one element (≡ leaf lines)
 * - Object container children (title=key) ≡ flat leaf entries of same keys/values
 * - Assembler injects braces, commas, and indentation
 * - Empty container / empty leaf array → "title": {} or "title": []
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
 * Non-empty trimmed lines of free-form text (blank lines dropped).
 * Shared by array leaf dual-path and smart-comma value joining.
 * @param {string|null|undefined} text
 * @returns {string[]}
 */
export function splitNonEmptyLines(text) {
  const lines = [];
  for (const line of String(text ?? '').split('\n')) {
    const t = line.trim();
    if (t) lines.push(t);
  }
  return lines;
}

/**
 * True when text already ends with a trailing comma (optional trailing space).
 * @param {string|null|undefined} text
 */
export function endsWithComma(text) {
  return /,\s*$/.test(String(text ?? ''));
}

/**
 * Join free-form pieces with a comma separator, without doubling a comma the
 * user already typed at the end of a piece. Does not strip intentional commas
 * or rewrite commas inside a piece.
 *
 * @param {string[]} parts
 * @param {string} [sep=', '] separator that starts with "," (e.g. ', ' or ',\n')
 * @returns {string}
 */
export function joinSmartCommaParts(parts, sep = ', ') {
  if (!parts || parts.length === 0) return '';
  if (parts.length === 1) return String(parts[0]);

  // sep is expected to begin with "," — gap without comma when previous ends with one
  const withComma = sep;
  const withoutComma = sep.replace(/^,\s*/, (m) => {
    // Keep whitespace / newline portion after the comma
    return sep.slice(m.length) || ' ';
  });

  let out = String(parts[0]);
  for (let i = 1; i < parts.length; i++) {
    const prev = parts[i - 1];
    const gap = endsWithComma(prev) ? withoutComma : withComma;
    // If previous already had trailing comma + space, avoid double spaces in gap
    if (endsWithComma(prev)) {
      out = out.replace(/,\s*$/, ',');
    }
    out += gap + String(parts[i]);
  }
  return out;
}

/**
 * Insert commas between non-empty lines of multi-line free-form value text.
 * Blank lines and interior commas are preserved; trailing commas already on a
 * line are not doubled. Single-line (or empty) input is returned unchanged.
 *
 * @param {string|null|undefined} content
 * @returns {string}
 */
export function applySmartCommasToLines(content) {
  const raw = String(content ?? '');
  if (!raw.includes('\n')) return raw;

  const lines = raw.split('\n');
  const nonEmptyIdx = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim()) nonEmptyIdx.push(i);
  }
  if (nonEmptyIdx.length <= 1) return raw;

  for (let k = 0; k < nonEmptyIdx.length - 1; k++) {
    const i = nonEmptyIdx[k];
    if (!endsWithComma(lines[i])) {
      lines[i] = lines[i].replace(/\s*$/, '') + ',';
    }
  }
  return lines.join('\n');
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
    if (isJunkObjectEntry(node)) continue;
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
 * Skip empty title + empty content scalars (no structure) — no junk keys.
 * @param {JsonAssemblyNode} node
 */
function isJunkObjectEntry(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.jsonIsArray) return false;
  const title = String(node.title ?? '').trim();
  const content = String(node.content ?? '').trim();
  const kids = Array.isArray(node.children) ? node.children : [];
  return title === '' && content === '' && kids.length === 0;
}

/**
 * Scalar child with no content and no nested structure → skip in arrays.
 * @param {JsonAssemblyNode} node
 */
function isEmptyArrayElement(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.jsonIsArray) {
    // Leaf array still emits [] even when empty — keep it
    return false;
  }
  const content = node.content ?? '';
  const kids = Array.isArray(node.children) ? node.children : [];
  return content.trim() === '' && kids.length === 0;
}

/**
 * One array element from a child node.
 * Plain scalars use the same non-empty-line text as leaf array lines (trim),
 * so container children ≡ leaf lines for the same element texts.
 * Nested arrays/containers still go through full emitValue.
 *
 * @param {JsonAssemblyNode} node
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 * @returns {string|null} null → skip
 */
function emitArrayElementFromNode(node, depth, ctx) {
  if (!node || isEmptyArrayElement(node)) return null;

  // Plain scalar: match leaf splitNonEmptyLines text (dual-path isomorphism)
  if (!node.isContainer && !node.jsonIsArray) {
    const lines = splitNonEmptyLines(node.content ?? '');
    if (lines.length === 0) return null;
    if (lines.length === 1) return lines[0];
    // Multi-line body on one child → one free-form element with smart commas
    return emitScalarValue(node.content ?? '', depth, ctx);
  }

  return emitValue(node, depth, ctx);
}

/**
 * Format already-emitted element strings as a comma-separated list
 * (with pretty pad or compact inline spacing).
 * @param {string[]} pieces
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 * @param {boolean} inline
 */
function formatElementList(pieces, depth, ctx, inline) {
  if (!pieces || pieces.length === 0) return '';
  if (inline || ctx.compact) {
    return joinSmartCommaParts(pieces, ', ');
  }
  const pad = ctx.unit.repeat(depth);
  const lines = [];
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const isLast = i === pieces.length - 1;
    if (isLast) {
      lines.push(`${pad}${piece}`);
    } else if (endsWithComma(piece)) {
      // Keep user comma; normalize trailing space before pad join
      lines.push(`${pad}${String(piece).replace(/\s*$/, '')}`);
    } else {
      lines.push(`${pad}${piece},`);
    }
  }
  return lines.join('\n');
}

/**
 * Value side of a key:value (or array element).
 * Free-form content is left alone for typing; only structural wrappers / smart
 * commas between pieces are added.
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
      return emitLeafArray(content, depth, ctx);
    }
    // Object leaf dual-path (3.8): title=key already applied; content = value
    // with smart commas between multi-line pieces + pretty continuation indent.
    return emitScalarValue(content, depth, ctx);
  }

  // Container: object or array wrap around content + children
  return emitBracketBlock(content, kids, depth, ctx, isArray);
}

/**
 * Object leaf / scalar value region (ticket 3.8).
 * - Single-line: preserved exactly (no trim, no rewrite).
 * - Multi-line pretty: smart commas between non-empty lines; blanks kept;
 *   continuation lines indented to the key’s depth (same structural pad as
 *   array element lines at that depth — compact→pretty holds layout).
 * - Multi-line compact: non-empty lines joined with smart commas on one line.
 *
 * @param {string} content
 * @param {number} depth indent depth of the key line / element line
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitScalarValue(content, depth, ctx) {
  const raw = content ?? '';
  if (!raw.includes('\n')) return raw;

  if (ctx.compact) {
    const parts = splitNonEmptyLines(raw);
    if (parts.length === 0) return '';
    return joinSmartCommaParts(parts, ', ');
  }

  return indentPrettyValueLines(applySmartCommasToLines(raw), depth, ctx);
}

/**
 * Pretty multi-line free-form value: first line stays on the key line;
 * later non-empty lines get the same depth pad as array elements at `depth`.
 * Blank lines preserved without pad.
 *
 * @param {string} text already smart-comma’d (or raw multi-line)
 * @param {number} depth
 * @param {{ unit: string }} ctx
 */
function indentPrettyValueLines(text, depth, ctx) {
  const lines = String(text ?? '').split('\n');
  if (lines.length <= 1) return text;

  const pad = ctx.unit.repeat(Math.max(0, depth));
  const out = [lines[0]];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      out.push('');
    } else {
      // Structural pad owns leading whitespace (array path trims pieces too)
      out.push(pad + line.replace(/^\s*/, ''));
    }
  }
  return out.join('\n');
}

/**
 * Leaf array dual-path (ticket 3.7): each non-empty content line → one element.
 * Isomorphic with container array children that hold the same element texts.
 *
 * pretty  → multi-line [ … ]
 * compact → single line [ … ]
 *
 * @param {string} content
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitLeafArray(content, depth, ctx) {
  const elements = splitNonEmptyLines(content);
  if (elements.length === 0) return '[]';

  if (ctx.compact) {
    return `[ ${joinSmartCommaParts(elements, ', ')} ]`;
  }

  const padClose = ctx.unit.repeat(depth);
  const body = formatElementList(elements, depth + 1, ctx, /* inline */ false);
  return `[\n${body}\n${padClose}]`;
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

  // Array container dual-path: children are elements; free-form content lines
  // (if any) also contribute elements so mixed pre-structured + kids works.
  if (asArray) {
    return emitArrayContainer(content, kids, depth, ctx);
  }

  // Object container — free-form content gets smart commas (same as leaf values)
  if (ctx.compact) {
    const parts = [];
    if (hasContent) {
      const folded = emitScalarValue(content, depth, ctx);
      if (folded) parts.push(folded);
    }
    if (hasKids) {
      const childBlock = emitObjectEntries(
        kids,
        depth + 1,
        ctx,
        /* inline */ true
      );
      if (childBlock) parts.push(childBlock);
    }
    if (parts.length === 0) return `${open}${close}`;
    return `${open} ${parts.join(', ')} ${close}`;
  }

  // Pretty object
  const innerDepth = depth + 1;
  const padClose = ctx.unit.repeat(depth);
  const lines = [open];

  if (hasContent) {
    // Free-form body lines sit inside braces — pad every non-empty line
    // (unlike leaf values where line 0 rides on the key line).
    const smart = applySmartCommasToLines(content);
    const pad = ctx.unit.repeat(innerDepth);
    for (const line of smart.split('\n')) {
      if (!line.trim()) lines.push('');
      else lines.push(pad + line.replace(/^\s*/, ''));
    }
  }

  if (hasKids) {
    const childBlock = emitObjectEntries(
      kids,
      innerDepth,
      ctx,
      /* inline */ false
    );
    if (childBlock) lines.push(childBlock);
  }

  lines.push(padClose + close);
  return lines.join('\n');
}

/**
 * Array container: content lines + child nodes → element list (≡ leaf path).
 * @param {string} content
 * @param {JsonAssemblyNode[]} kids
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitArrayContainer(content, kids, depth, ctx) {
  const pieces = [];

  // Free-form content lines become elements (same as leaf)
  for (const line of splitNonEmptyLines(content)) {
    pieces.push(line);
  }

  // Structured children (same element text rules as leaf lines)
  if (kids && kids.length > 0) {
    for (const node of kids) {
      const el = emitArrayElementFromNode(node, depth + 1, ctx);
      if (el !== null) pieces.push(el);
    }
  }

  if (pieces.length === 0) return '[]';

  if (ctx.compact) {
    return `[ ${joinSmartCommaParts(pieces, ', ')} ]`;
  }

  const padClose = ctx.unit.repeat(depth);
  const body = formatElementList(pieces, depth + 1, ctx, /* inline */ false);
  return `[\n${body}\n${padClose}]`;
}
