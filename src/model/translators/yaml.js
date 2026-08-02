/**
 * YAML translator
 *
 * Emits graph structure as YAML-like text around free-form node content.
 * Never re-parses or “fixes” free-form content the user typed inside a node.
 *
 * Rules (Product Spec §5.3 — parallel to JSON):
 * - Regular node → title: value
 * - Container mapping → title: + nested indented children
 * - Container / node sequence → title: + `- ` list items
 * - Empty mapping → title: {}
 * - Empty sequence → title: []
 *
 * node.settings.yamlIsSequence swaps mapping ↔ sequence.
 * Indentation uses Head indentSize (significant whitespace).
 */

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
      // Regular node as sequence wrapper around free-form content
      if (!content) return { kind: 'empty-seq' };
      return {
        kind: 'block',
        text: formatSequenceLines([contentAsSeqItem(content, depth + 1, ctx)], ctx)
      };
    }
    // Scalar mapping value — free-form content as-is on same line when single-line
    if (!content.includes('\n')) {
      return { kind: 'inline', text: content };
    }
    // Multi-line free-form: block under key (verbatim lines, indented)
    return {
      kind: 'block',
      text: indentBlock(content, depth + 1, ctx)
    };
  }

  // Container
  if (isSeq) {
    return emitSequenceBody(content, kids, depth, ctx);
  }
  return emitMappingBody(content, kids, depth, ctx);
}

function emitMappingBody(content, kids, depth, ctx) {
  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;
  if (!hasContent && !hasKids) return { kind: 'empty-map' };

  const lines = [];
  if (hasContent) {
    lines.push(indentBlock(content, depth + 1, ctx));
  }
  if (hasKids) {
    for (const child of kids) {
      if (!child) continue;
      lines.push(emitMappingEntry(child, depth + 1, ctx));
    }
  }
  return { kind: 'block', text: lines.filter(Boolean).join('\n') };
}

function emitSequenceBody(content, kids, depth, ctx) {
  const hasContent = content.length > 0;
  const hasKids = kids && kids.length > 0;
  if (!hasContent && !hasKids) return { kind: 'empty-seq' };

  const items = [];
  if (hasContent) {
    items.push(contentAsSeqItem(content, depth + 1, ctx));
  }
  if (hasKids) {
    for (const child of kids) {
      if (!child) continue;
      items.push(emitSequenceItem(child, depth + 1, ctx));
    }
  }
  return { kind: 'block', text: items.filter(Boolean).join('\n') };
}

/**
 * Free-form content as one sequence item at depth (the `- ` line depth).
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
 */
function emitSequenceItem(node, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  const isSeq = !!node.yamlIsSequence;
  const kids = Array.isArray(node.children) ? node.children : [];
  const content = node.content ?? '';
  const isContainer = !!node.isContainer;

  // Scalar list element: use free-form content (title is not a key in sequence context)
  if (!isContainer && !isSeq) {
    return contentAsSeqItem(content, depth, ctx);
  }

  // Nested sequence as list element
  if (isSeq) {
    const body = emitSequenceBody(content, kids, depth, ctx);
    if (body.kind === 'empty-seq') return `${pad}- []`;
    // Put first line after "- " and keep rest
    return prefixDashBlock(body.text, depth, ctx);
  }

  // Mapping container as list element:
  // - name: Ada
  //   role: admin
  if (!isContainer) {
    return contentAsSeqItem(content, depth, ctx);
  }

  const body = emitMappingBody(content, kids, depth, ctx);
  if (body.kind === 'empty-map') return `${pad}- {}`;
  if (body.kind === 'inline') return `${pad}- ${body.text}`;
  return prefixDashBlock(body.text, depth, ctx);
}

/**
 * Take a multi-line block that was indented as if under a key at `depth`,
 * and re-prefix so the first line is `depth + "- "` and continuations align.
 *
 * emitMappingEntry at depth+1 produces lines starting with unit.repeat(depth+1).
 * For sequence items we want:
 *   pad + "- " + firstLineWithoutItsPad
 *   pad + "  " + subsequent without over-indent issues
 *
 * Simpler approach: emit children as mapping entries at depth 0 (no pad),
 * then prefix first with `pad- ` and rest with `pad  `.
 */
function prefixDashBlock(blockText, depth, ctx) {
  const pad = ctx.unit.repeat(depth);
  if (!blockText) return `${pad}-`;
  const lines = blockText.split('\n');
  // Strip leading indent that was applied for nested depth (depth+1)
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

function formatSequenceLines(items) {
  return items.filter(Boolean).join('\n');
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
