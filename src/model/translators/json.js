/**
 * JSON translator
 *
 * Emits graph structure as JSON-like text around free-form node content.
 * Never re-parses or “fixes” free-form content the user typed inside a node
 * (no type coercion / auto-quoting). Structural helpers may insert commas
 * and brackets around free-form pieces — except pre-structured bodies (4.1).
 *
 * Rules (Product Spec §5.2 + dual-path tickets 3.7 / 3.8 + hardening 4.1):
 * - Regular node → "title": value (object leaf dual-path)
 * - Multi-line object values: smart commas between non-empty lines
 * - Pre-structured multi-line object/array bodies (trim starts with {/[ and
 *   ends with }/]) are left completely alone: no smart commas, no compact
 *   fold, no strip of interior whitespace; graph only pads around them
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
 * - compact — each object/array node is a single line (children folded inline);
 *   pre-structured multi-line bodies are not folded (4.1)
 */

import { splitNonEmptyLines as splitNonEmptyLinesShared } from '../documentStructure.js';
import {
  joinDocumentSegments,
  pushChrome,
  pushTitle,
  pushBody
} from '../documentSegments.js';

/**
 * Escape a string for use as a JSON object key (always double-quoted).
 * @param {string} title
 */
export function jsonKey(title) {
  return JSON.stringify(String(title ?? ''));
}

/**
 * True when free-form content looks like a complete JSON object/array the user
 * typed by hand (pre-structured). Heuristic only — does not parse.
 *
 * Pre-structured bodies must be left completely alone (ticket 4.1): no smart
 * commas, no compact line-fold, no stripping of interior whitespace. The graph
 * still adds structure *around* them (keys, container braces).
 *
 * Dual-path value pieces (e.g. lines "1", "2", "3") are not pre-structured.
 *
 * @param {string|null|undefined} text
 * @returns {boolean}
 */
export function isPrestructuredJson(text) {
  const t = String(text ?? '').trim();
  if (t.length < 2) return false;
  const open = t[0];
  const close = t[t.length - 1];
  return (open === '{' && close === '}') || (open === '[' && close === ']');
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
 * Non-empty trimmed lines (Dual-path). Re-export from documentStructure.
 * @param {string|null|undefined} text
 * @returns {string[]}
 */
export function splitNonEmptyLines(text) {
  return splitNonEmptyLinesShared(text);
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
 * Annotated emit for a forest of JSON assembly roots.
 * Roots are wrapped in a top-level object — always multi-line, one entry per node.
 *
 * @param {JsonAssemblyNode[]} roots
 * @param {JsonTranslateOptions} [options]
 * @returns {import('../documentSegments.js').DocumentSegment[]}
 */
export function emitJson(roots, options = {}) {
  if (!roots || roots.length === 0) return [];

  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);
  const compact = normalizeJsonLayout(options.layout) === 'compact';
  const ctx = { unit, compact };
  const out = [];

  pushChrome(out, '{\n');
  const start = out.length;
  emitObjectEntries(out, roots, 1, ctx, /* inline */ false);
  if (out.length === start) {
    pushChrome(out, '}');
  } else {
    pushChrome(out, '\n}');
  }
  return out;
}

/**
 * Translate a forest of assembly tree roots to JSON-like text.
 * Roots are wrapped in a top-level object — always multi-line, one entry per node.
 *
 * @param {JsonAssemblyNode[]} roots
 * @param {JsonTranslateOptions} [options]
 * @returns {string}
 */
export function translateJson(roots, options = {}) {
  return joinDocumentSegments(emitJson(roots, options));
}

/**
 * Emit object entries (key: value).
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode[]} nodes
 * @param {number} depth indent depth when multi-line
 * @param {{ unit: string, compact: boolean }} ctx
 * @param {boolean} inline true → single-line join (inside compact {} / [])
 */
function emitObjectEntries(out, nodes, depth, ctx, inline) {
  if (!nodes || nodes.length === 0) return;
  let first = true;
  for (const node of nodes) {
    if (!node) continue;
    if (isJunkObjectEntry(node)) continue;
    if (!first) pushChrome(out, inline ? ', ' : ',\n');
    first = false;
    if (!inline) pushChrome(out, ctx.unit.repeat(depth));
    emitJsonKey(out, node);
    pushChrome(out, ': ');
    emitValue(out, node, depth, ctx);
  }
}

/**
 * `"key"` with quotes as chrome and the JSON-string interior as the title slot.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 */
function emitJsonKey(out, node) {
  const raw = String(node.title ?? '');
  const key = jsonKey(raw);
  if (key.length >= 2 && key.startsWith('"') && key.endsWith('"')) {
    pushChrome(out, '"');
    pushTitle(out, node);
    pushChrome(out, '"');
    return;
  }
  pushTitle(out, node);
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
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 * @returns {boolean} false → skip
 */
function emitArrayElementFromNode(out, node, depth, ctx) {
  if (!node || isEmptyArrayElement(node)) return false;

  // Plain scalar: match leaf splitNonEmptyLines text (dual-path isomorphism)
  if (!node.isContainer && !node.jsonIsArray) {
    const lines = splitNonEmptyLines(node.content ?? '');
    if (lines.length === 0) return false;
    if (lines.length === 1) {
      pushBody(out, node, { text: lines[0] });
      return true;
    }
    emitScalarValue(out, node, node.content ?? '', depth, ctx);
    return true;
  }

  emitValue(out, node, depth, ctx);
  return true;
}

/**
 * Value side of a key:value (or array element).
 * Free-form content is left alone for typing; only structural wrappers / smart
 * commas between pieces are added.
 *
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {number} depth depth of the key line / element line
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitValue(out, node, depth, ctx) {
  const isArray = !!node.jsonIsArray;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  if (!isContainer) {
    if (isArray) {
      emitLeafArray(out, node, content, depth, ctx);
      return;
    }
    emitScalarValue(out, node, content, depth, ctx);
    return;
  }

  emitBracketBlock(out, node, content, kids, depth, ctx, isArray);
}

/**
 * Object leaf / scalar value region (ticket 3.8 + 4.1).
 * - Single-line: preserved exactly (no trim, no rewrite).
 * - Pre-structured multi-line (ticket 4.1): left completely alone aside from
 *   structural continuation pad; no smart commas, no compact fold, no strip.
 * - Multi-line pretty (dual-path pieces): smart commas between non-empty lines;
 *   blanks kept; continuation lines indented to the key’s depth.
 * - Multi-line compact (dual-path pieces): non-empty lines joined with smart commas.
 *
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string} content
 * @param {number} depth indent depth of the key line / element line
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitScalarValue(out, node, content, depth, ctx) {
  const raw = content ?? '';
  if (!raw.includes('\n')) {
    pushBody(out, node, { text: raw });
    return;
  }

  if (isPrestructuredJson(raw)) {
    emitPrettyValueLines(out, node, raw, depth, ctx, /* preserveInterior */ true);
    return;
  }

  if (ctx.compact) {
    const parts = splitNonEmptyLines(raw);
    if (parts.length === 0) {
      pushBody(out, node, { text: '' });
      return;
    }
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) {
        pushChrome(out, endsWithComma(parts[i - 1]) ? ' ' : ', ');
      }
      pushBody(out, node, { text: parts[i] });
    }
    return;
  }

  emitPrettyValueLines(out, node, raw, depth, ctx, false);
}

/**
 * Pretty multi-line free-form value: first line stays on the key line;
 * later non-empty lines get the same depth pad as array elements at `depth`.
 *
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string} text already smart-comma’d (or raw multi-line)
 * @param {number} depth
 * @param {{ unit: string }} ctx
 * @param {boolean} [preserveInterior=false]
 */
function emitPrettyValueLines(out, node, text, depth, ctx, preserveInterior = false) {
  const lines = String(text ?? '').split('\n');
  if (lines.length <= 1) {
    pushBody(out, node, { text });
    return;
  }

  const pad = ctx.unit.repeat(Math.max(0, depth));
  const nonEmptyIdx = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim()) nonEmptyIdx.push(i);
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isLast = i === lines.length - 1;
    if (!line.trim()) {
      if (!isLast) pushChrome(out, '\n');
      continue;
    }
    if (i > 0) pushChrome(out, pad);
    if (preserveInterior) {
      pushBody(out, node, { text: line });
    } else {
      const piece = i === 0 ? line : line.replace(/^\s*/, '');
      const isLastNonEmpty = nonEmptyIdx[nonEmptyIdx.length - 1] === i;
      if (!isLastNonEmpty && !endsWithComma(piece)) {
        pushBody(out, node, { text: piece.replace(/\s*$/, '') });
        pushChrome(out, ',');
      } else {
        pushBody(out, node, { text: piece });
      }
    }
    if (!isLast) pushChrome(out, '\n');
  }
}

/**
 * Leaf array dual-path (ticket 3.7): each non-empty content line → one element.
 * Isomorphic with container array children that hold the same element texts.
 *
 * pretty  → multi-line [ … ]
 * compact → single line [ … ]
 *
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string} content
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitLeafArray(out, node, content, depth, ctx) {
  if (isPrestructuredJson(content)) {
    emitScalarValue(out, node, content, depth, ctx);
    return;
  }

  const elements = splitNonEmptyLines(content);
  if (elements.length === 0) {
    pushChrome(out, '[');
    pushBody(out, node, { text: '' });
    pushChrome(out, ']');
    return;
  }
  emitArrayFromLinePieces(out, node, elements, depth, ctx);
}

/**
 * Format this node's Dual-path content lines as [ … ] pretty or compact.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string[]} pieces
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitArrayFromLinePieces(out, node, pieces, depth, ctx) {
  if (!pieces || pieces.length === 0) {
    pushChrome(out, '[');
    pushBody(out, node, { text: '' });
    pushChrome(out, ']');
    return;
  }
  if (ctx.compact) {
    pushChrome(out, '[ ');
    for (let i = 0; i < pieces.length; i++) {
      if (i > 0) pushChrome(out, endsWithComma(pieces[i - 1]) ? ' ' : ', ');
      pushBody(out, node, { text: pieces[i] });
    }
    pushChrome(out, ' ]');
    return;
  }
  const pad = ctx.unit.repeat(depth + 1);
  const padClose = ctx.unit.repeat(depth);
  pushChrome(out, '[\n');
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const isLast = i === pieces.length - 1;
    pushChrome(out, pad);
    if (isLast) {
      pushBody(out, node, { text: piece });
    } else if (endsWithComma(piece)) {
      pushBody(out, node, { text: String(piece).replace(/\s*$/, '') });
    } else {
      pushBody(out, node, { text: piece });
      pushChrome(out, ',');
    }
    if (!isLast) pushChrome(out, '\n');
  }
  pushChrome(out, `\n${padClose}]`);
}

/**
 * Emit { … } or [ … ] for containers.
 *
 * compact → entire node on one line (children folded inline)
 * pretty  → multi-line with indented children (one child node per line)
 *
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string} content
 * @param {JsonAssemblyNode[]} kids
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 * @param {boolean} asArray
 */
function emitBracketBlock(out, node, content, kids, depth, ctx, asArray) {
  const open = asArray ? '[' : '{';
  const close = asArray ? ']' : '}';
  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;

  if (!hasContent && !hasKids) {
    pushChrome(out, open);
    pushBody(out, node, { text: '' });
    pushChrome(out, close);
    return;
  }

  if (hasContent && isPrestructuredJson(content) && !hasKids) {
    emitScalarValue(out, node, content, depth, ctx);
    return;
  }

  if (asArray) {
    emitArrayContainer(out, node, content, kids, depth, ctx);
    return;
  }

  if (ctx.compact) {
    if (hasContent && isPrestructuredJson(content)) {
      emitObjectContainerPretty(out, node, content, kids, depth, ctx, true);
      return;
    }
    emitCompactObjectContainer(out, node, content, kids, depth, ctx);
    return;
  }

  emitObjectContainerPretty(out, node, content, kids, depth, ctx, false);
}

/**
 * Compact object container: `{ k: v, k: v }` on one line.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string} content
 * @param {JsonAssemblyNode[]} kids
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitCompactObjectContainer(out, node, content, kids, depth, ctx) {
  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;
  const inner = [];
  if (hasContent) emitScalarValue(inner, node, content, depth, ctx);
  const contentLen = inner.length;
  if (hasKids) emitObjectEntries(inner, kids, depth + 1, ctx, /* inline */ true);
  if (inner.length === 0) {
    pushChrome(out, '{');
    pushBody(out, node, { text: '' });
    pushChrome(out, '}');
    return;
  }
  if (contentLen > 0 && inner.length > contentLen) {
    inner.splice(contentLen, 0, { kind: 'chrome', text: ', ' });
  }
  pushChrome(out, '{ ');
  out.push(...inner);
  pushChrome(out, ' }');
}

/**
 * Pretty (multi-line) object container body.
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string} content
 * @param {JsonAssemblyNode[]} kids
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 * @param {boolean} forcePreserve when true, treat content as pre-structured
 */
function emitObjectContainerPretty(out, node, content, kids, depth, ctx, forcePreserve) {
  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;
  const innerDepth = depth + 1;
  const padClose = ctx.unit.repeat(depth);
  const preserve =
    forcePreserve || (hasContent && isPrestructuredJson(content));

  pushChrome(out, '{');
  if (hasContent) {
    const pad = ctx.unit.repeat(innerDepth);
    const lines = String(content).split('\n');
    const nonEmptyIdx = [];
    if (!preserve) {
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim()) nonEmptyIdx.push(i);
      }
    }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      pushChrome(out, '\n');
      if (!line.trim()) continue;
      pushChrome(out, pad);
      if (preserve) {
        pushBody(out, node, { text: line });
        continue;
      }
      const piece = line.replace(/^\s*/, '');
      const isLastNonEmpty = nonEmptyIdx[nonEmptyIdx.length - 1] === i;
      if (!isLastNonEmpty && !endsWithComma(piece)) {
        pushBody(out, node, { text: piece.replace(/\s*$/, '') });
        pushChrome(out, ',');
      } else {
        pushBody(out, node, { text: piece });
      }
    }
  }

  if (hasKids) {
    const before = out.length;
    // Children are one block after a newline
    const childOut = [];
    emitObjectEntries(childOut, kids, innerDepth, ctx, /* inline */ false);
    if (childOut.length) {
      pushChrome(out, '\n');
      out.push(...childOut);
    } else if (before) {
      /* no children emitted */
    }
  }

  pushChrome(out, `\n${padClose}}`);
}

/**
 * Array container: content lines + child nodes → element list (≡ leaf path).
 * @param {import('../documentSegments.js').DocumentSegment[]} out
 * @param {JsonAssemblyNode} node
 * @param {string} content
 * @param {JsonAssemblyNode[]} kids
 * @param {number} depth
 * @param {{ unit: string, compact: boolean }} ctx
 */
function emitArrayContainer(out, node, content, kids, depth, ctx) {
  const linePieces = [];
  let prestruct = false;
  if (content && content.length > 0) {
    if (isPrestructuredJson(content)) {
      prestruct = true;
    } else {
      for (const line of splitNonEmptyLines(content)) linePieces.push(line);
    }
  }

  const childNodes = [];
  if (kids && kids.length > 0) {
    for (const child of kids) {
      if (!child || isEmptyArrayElement(child)) continue;
      childNodes.push(child);
    }
  }

  const total =
    (prestruct ? 1 : 0) + linePieces.length + childNodes.length;
  if (total === 0) {
    pushChrome(out, '[');
    pushBody(out, node, { text: '' });
    pushChrome(out, ']');
    return;
  }

  if (ctx.compact) {
    pushChrome(out, '[ ');
    let n = 0;
    const comma = () => {
      if (n > 0) pushChrome(out, ', ');
      n += 1;
    };
    if (prestruct) {
      comma();
      emitScalarValue(out, node, content, depth + 1, ctx);
    }
    for (const line of linePieces) {
      comma();
      pushBody(out, node, { text: line });
    }
    for (const child of childNodes) {
      comma();
      emitArrayElementFromNode(out, child, depth + 1, ctx);
    }
    pushChrome(out, ' ]');
    return;
  }

  const pad = ctx.unit.repeat(depth + 1);
  const padClose = ctx.unit.repeat(depth);
  pushChrome(out, '[\n');
  let index = 0;
  const emitCommaNl = (lastText) => {
    if (index === total - 1) return;
    if (!endsWithComma(lastText)) pushChrome(out, ',');
    pushChrome(out, '\n');
  };

  if (prestruct) {
    pushChrome(out, pad);
    const before = out.length;
    emitScalarValue(out, node, content, depth + 1, ctx);
    const last = out.length > before ? out[out.length - 1].text : '';
    emitCommaNl(last);
    index += 1;
  }
  for (const line of linePieces) {
    pushChrome(out, pad);
    if (index === total - 1) {
      pushBody(out, node, { text: line });
    } else if (endsWithComma(line)) {
      pushBody(out, node, { text: String(line).replace(/\s*$/, '') });
      pushChrome(out, '\n');
    } else {
      pushBody(out, node, { text: line });
      pushChrome(out, ',\n');
    }
    index += 1;
  }
  for (const child of childNodes) {
    pushChrome(out, pad);
    const before = out.length;
    emitArrayElementFromNode(out, child, depth + 1, ctx);
    const last = out.length > before ? out[out.length - 1].text : '';
    emitCommaNl(last);
    index += 1;
  }
  pushChrome(out, `\n${padClose}]`);
}
