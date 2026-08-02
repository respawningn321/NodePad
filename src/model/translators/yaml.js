/**
 * YAML translator
 *
 * Emits graph structure as YAML-like text around free-form node content.
 * Never re-parses free-form content into a YAML AST (no type coercion).
 *
 * Rules (Product Spec §5.3 + dual-path tickets 3.9 / 3.10 + hardening 4.1):
 * - Regular node → title: value (mapping leaf)
 * - Multi-line values → block under key with structural indent
 * - Pre-structured multi-line bodies are left alone aside from structural pad
 *   (blank lines and user interior indent preserved)
 * - Sequence leaf (yamlIsSequence): each non-empty content line → one `- ` item
 * - Sequence container: each non-empty child → one item (≡ leaf lines)
 * - Mapping container → title: + nested indented children
 * - Empty mapping → title: {} (outline remains visible)
 * - Empty sequence → title: [] (outline remains visible)
 *
 * node.settings.yamlIsSequence swaps mapping ↔ sequence.
 * Indentation uses Head indentSize (significant whitespace).
 */

/**
 * Non-empty trimmed lines (blank lines dropped).
 * Shared by sequence leaf dual-path.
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
 * @typedef {object} YamlAssemblyNode
 * @property {string} id
 * @property {string} [title]
 * @property {string} [content]
 * @property {boolean} [isContainer]
 * @property {boolean} [yamlIsSequence]
 * @property {YamlAssemblyNode[]} [children]
 */

/**
 * @typedef {object} YamlTranslateOptions
 * @property {number} [indentSize] spaces per level (default 2)
 */

/**
 * Translate a forest of assembly tree roots to YAML-like text.
 *
 * @param {YamlAssemblyNode[]} roots
 * @param {YamlTranslateOptions} [options]
 * @returns {string}
 */
export function translateYaml(roots, options = {}) {
  if (!roots || roots.length === 0) return '';

  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);
  const ctx = { unit };

  const parts = [];
  for (const node of roots) {
    if (!node) continue;
    if (isJunkMappingEntry(node)) continue;
    parts.push(emitMappingEntry(node, 0, ctx));
  }
  return parts.filter(p => p != null && p !== '').join('\n');
}

/**
 * `key: value` or `key:` + nested block at `depth`.
 */
function emitMappingEntry(node, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const key = formatKey(node.title);
  const body = emitNodeBody(node, depth, ctx);

  if (body.kind === 'inline') {
    return `${pad}${key}: ${body.text}`;
  }
  if (body.kind === 'empty-map') {
    return `${pad}${key}: {}`;
  }
  if (body.kind === 'empty-seq') {
    return `${pad}${key}: []`;
  }
  // block: text is multi-line body without trailing newline requirement
  if (!body.text) {
    return `${pad}${key}:`;
  }
  return `${pad}${key}:\n${body.text}`;
}

/**
 * Body of a node as mapping value (not including the key line).
 * @returns {{ kind: 'inline'|'block'|'empty-map'|'empty-seq', text?: string }}
 */
function emitNodeBody(node, depth, ctx) {
  const isSeq = !!node.yamlIsSequence;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  if (!isContainer) {
    if (isSeq) {
      // Leaf sequence dual-path (3.9): each non-empty line → one item
      return emitLeafSequenceBody(content, depth, ctx);
    }
    // Mapping leaf dual-path (3.10): title=key, content=value
    return emitMappingLeafValue(content, depth, ctx);
  }

  // Container
  if (isSeq) {
    return emitSequenceBody(content, kids, depth, ctx);
  }
  return emitMappingBody(content, kids, depth, ctx);
}

/**
 * Mapping leaf value (ticket 3.10).
 * Single-line → inline; multi-line → block with structural indent.
 * Free-form text is not type-coerced; blank-only → empty inline.
 */
function emitMappingLeafValue(content, depth, ctx) {
  const raw = content ?? '';
  if (!raw.includes('\n')) {
    return { kind: 'inline', text: raw };
  }
  // Multi-line free-form: block under key (structural indent only)
  const nonEmpty = splitNonEmptyLines(raw);
  if (nonEmpty.length === 0) {
    return { kind: 'inline', text: '' };
  }
  return {
    kind: 'block',
    text: indentBlock(raw, depth + 1, ctx)
  };
}

/**
 * Leaf sequence: non-empty content lines → `- ` items (≡ container children).
 */
function emitLeafSequenceBody(content, depth, ctx) {
  const lines = splitNonEmptyLines(content);
  if (lines.length === 0) return { kind: 'empty-seq' };
  const items = lines.map(line => contentAsSeqItem(line, depth + 1, ctx));
  return { kind: 'block', text: items.join('\n') };
}

function emitMappingBody(content, kids, depth, ctx) {
  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;
  if (!hasContent && !hasKids) return { kind: 'empty-map' };

  const lines = [];
  if (hasContent) {
    // Free-form content under mapping: structural indent (multi-line smart layout)
    lines.push(indentBlock(content, depth + 1, ctx));
  }
  if (hasKids) {
    for (const child of kids) {
      if (!child || isJunkMappingEntry(child)) continue;
      lines.push(emitMappingEntry(child, depth + 1, ctx));
    }
  }
  const text = lines.filter(Boolean).join('\n');
  if (!text) return { kind: 'empty-map' };
  return { kind: 'block', text };
}

/**
 * Sequence container dual-path: content lines + children → item list.
 */
function emitSequenceBody(content, kids, depth, ctx) {
  const items = [];

  // Free-form content lines become items (same as leaf)
  for (const line of splitNonEmptyLines(content)) {
    items.push(contentAsSeqItem(line, depth + 1, ctx));
  }

  if (kids && kids.length > 0) {
    for (const child of kids) {
      if (!child || isEmptySeqElement(child)) continue;
      const item = emitSequenceItem(child, depth + 1, ctx);
      if (item) items.push(item);
    }
  }

  if (items.length === 0) return { kind: 'empty-seq' };
  return { kind: 'block', text: items.join('\n') };
}

/**
 * Skip empty scalar children in sequences (no junk).
 */
function isEmptySeqElement(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.yamlIsSequence) return false; // leaf seq still emits []
  const content = node.content ?? '';
  const kids = Array.isArray(node.children) ? node.children : [];
  return content.trim() === '' && kids.length === 0;
}

/**
 * Skip empty title + empty content scalars in mappings (no junk keys).
 */
function isJunkMappingEntry(node) {
  if (!node) return true;
  if (node.isContainer) return false;
  if (node.yamlIsSequence) return false;
  const title = String(node.title ?? '').trim();
  const content = String(node.content ?? '').trim();
  const kids = Array.isArray(node.children) ? node.children : [];
  return title === '' && content === '' && kids.length === 0;
}

/**
 * Free-form content as one sequence item at depth (the `- ` line depth).
 * Content is left alone beyond the structural `- ` prefix.
 */
function contentAsSeqItem(content, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const lines = String(content).split('\n');
  const out = [`${pad}- ${lines[0]}`];
  const cont = ctx.unit.repeat(depth + 1);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    out.push(line.length > 0 ? cont + line : line);
  }
  return out.join('\n');
}

/**
 * Sequence item for a child node at `depth` (indent of the `-`).
 * Plain scalars use trimmed single-line text (≡ leaf splitNonEmptyLines).
 */
function emitSequenceItem(node, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const isSeq = !!node.yamlIsSequence;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  // Scalar list element: free-form content (title is not a key in sequence context)
  if (!isContainer && !isSeq) {
    const lines = splitNonEmptyLines(content);
    if (lines.length === 0) return '';
    if (lines.length === 1) return contentAsSeqItem(lines[0], depth, ctx);
    // Multi-line body as one free-form item (preserve newlines in body)
    return contentAsSeqItem(content, depth, ctx);
  }

  // Nested sequence as list element
  if (isSeq) {
    const body = isContainer
      ? emitSequenceBody(content, kids, depth, ctx)
      : emitLeafSequenceBody(content, depth, ctx);
    if (body.kind === 'empty-seq') return `${pad}- []`;
    return prefixDashBlock(body.text, depth, ctx);
  }

  // Mapping container as list element
  const body = emitMappingBody(content, kids, depth, ctx);
  if (body.kind === 'empty-map') return `${pad}- {}`;
  if (body.kind === 'inline') return `${pad}- ${body.text}`;
  return prefixDashBlock(body.text, depth, ctx);
}

/**
 * Take a multi-line block indented as if under a key at `depth`,
 * and re-prefix so the first line is `depth + "- "` and continuations align.
 */
function prefixDashBlock(blockText, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  if (!blockText) return `${pad}-`;
  const lines = blockText.split('\n');
  const strip = ctx.unit.repeat(depth + 1);
  const stripped = lines.map(line =>
    line.startsWith(strip) ? line.slice(strip.length) : line
  );
  const out = [`${pad}- ${stripped[0]}`];
  const cont = pad + '  ';
  for (let i = 1; i < stripped.length; i++) {
    const line = stripped[i];
    out.push(line.length > 0 ? cont + line : line);
  }
  return out.join('\n');
}

function indentBlock(text, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  return String(text)
    .split('\n')
    .map(line => (line.length > 0 ? pad + line : line))
    .join('\n');
}

/** YAML plain key — quote when special characters present */
export function formatYamlKey(title) {
  return formatKey(title);
}

function formatKey(title) {
  const t = String(title ?? '');
  if (!t) return '""';
  if (/[:#{}[\],&*!|>'"%@`]/.test(t) || /^\s|\s$/.test(t) || t.includes('\n')) {
    return JSON.stringify(t);
  }
  return t;
}
