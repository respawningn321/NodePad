/**
 * Markdown translator
 *
 * Emits graph structure as Markdown around free-form node content.
 * Never re-parses or “fixes” free-form content the user typed inside a node.
 *
 * Rules (Product Spec §5.4):
 * - Regular node → content as-is
 * - Container → title becomes heading or list item; children nest underneath
 * - Empty container → still emit heading/list line so the outline remains visible
 *
 * node.settings:
 * - mdHeadingLevel: 1–6 (heading mode; default from nest depth when unset)
 * - mdListType: 'ul' | 'ol' (when set, list mode wins over heading)
 * - mdBlockquote: boolean (prefix emitted block with "> ")
 */

/**
 * @typedef {object} MdAssemblyNode
 * @property {string} id
 * @property {string} [title]
 * @property {string} [content]
 * @property {boolean} [isContainer]
 * @property {number|null} [mdHeadingLevel]
 * @property {'ul'|'ol'|null} [mdListType]
 * @property {boolean} [mdBlockquote]
 * @property {MdAssemblyNode[]} [children]
 */

/**
 * @typedef {object} MdTranslateOptions
 * @property {number} [indentSize] spaces per nest level (default 2)
 */

/**
 * Clamp heading level to 1–6, or null when unset / invalid.
 * @param {unknown} level
 * @returns {number|null}
 */
export function normalizeMdHeadingLevel(level) {
  if (level == null || level === '') return null;
  const n = Number(level);
  if (!Number.isFinite(n)) return null;
  const i = Math.floor(n);
  if (i < 1) return 1;
  if (i > 6) return 6;
  return i;
}

/**
 * Normalize list type to 'ul' | 'ol' | null.
 * @param {unknown} listType
 * @returns {'ul'|'ol'|null}
 */
export function normalizeMdListType(listType) {
  if (listType == null || listType === '') return null;
  const t = String(listType).toLowerCase().trim();
  if (t === 'ul' || t === 'unordered' || t === 'bullet' || t === '-') return 'ul';
  if (t === 'ol' || t === 'ordered' || t === 'number' || t === '1') return 'ol';
  return null;
}

/**
 * Translate a forest of assembly tree roots to Markdown text.
 *
 * @param {MdAssemblyNode[]} roots
 * @param {MdTranslateOptions} [options]
 * @returns {string}
 */
export function translateMarkdown(roots, options = {}) {
  if (!roots || roots.length === 0) return '';

  const indentSize =
    Number.isFinite(options.indentSize) && options.indentSize >= 0
      ? Math.floor(options.indentSize)
      : 2;
  const unit = ' '.repeat(indentSize);
  const ctx = { unit };

  /** @type {{ text: string, isList: boolean }[]} */
  const parts = [];
  for (let i = 0; i < roots.length; i++) {
    const node = roots[i];
    if (!node) continue;
    const block = emitNode(node, {
      ctx,
      depth: 0,
      listDepth: 0,
      index: i + 1,
      parentIsList: false
    });
    if (!block) continue;
    // Structural list (container + list type) — not free-form that looks like a list
    const isList =
      !!node.isContainer &&
      normalizeMdListType(node.mdListType) != null;
    parts.push({ text: block, isList });
  }
  return joinRootBlocks(parts);
}

/**
 * Join top-level blocks: consecutive structural list items stay tight (`\n`);
 * other blocks are separated by a blank line (`\n\n`) for readable MD.
 * Uses node structure flags only — never sniffs free-form content.
 * @param {{ text: string, isList: boolean }[]} parts
 */
function joinRootBlocks(parts) {
  if (parts.length === 0) return '';
  let out = parts[0].text;
  for (let i = 1; i < parts.length; i++) {
    const prev = parts[i - 1];
    const cur = parts[i];
    const sep = prev.isList && cur.isList ? '\n' : '\n\n';
    out += sep + cur.text;
  }
  return out;
}

/**
 * @param {MdAssemblyNode} node
 * @param {{
 *   ctx: { unit: string },
 *   depth: number,
 *   listDepth: number,
 *   index: number,
 *   parentIsList: boolean
 * }} env
 * @returns {string}
 */
function emitNode(node, env) {
  const isContainer = !!node.isContainer;
  const content = node.content ?? '';
  const kids = Array.isArray(node.children) ? node.children : [];
  const listType = normalizeMdListType(node.mdListType);
  const isList = listType === 'ul' || listType === 'ol';
  const isQuote = !!node.mdBlockquote;

  let block;
  if (!isContainer) {
    block = emitRegular(content, env);
  } else if (isList) {
    block = emitListContainer(node, listType, content, kids, env);
  } else {
    block = emitHeadingContainer(node, content, kids, env);
  }

  if (isQuote && block) {
    block = asBlockquote(block);
  }
  return block;
}

/**
 * Regular node: free-form content only (title never used).
 * When nested under a list item, indent non-empty lines.
 */
function emitRegular(content, env) {
  if (!content) return '';
  if (env.parentIsList && env.listDepth > 0) {
    return indentBlock(content, env.listDepth, env.ctx);
  }
  return content;
}

/**
 * Container as heading: `# Title` + content + children.
 */
function emitHeadingContainer(node, content, kids, env) {
  const level = resolveHeadingLevel(node, env.depth);
  const title = String(node.title ?? '');
  const marker = '#'.repeat(level);
  const headLine = title ? `${marker} ${title}` : marker;

  const parts = [headLine];
  if (content) parts.push(content);

  const childEnvBase = {
    ctx: env.ctx,
    depth: env.depth + 1,
    listDepth: 0,
    parentIsList: false
  };
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i];
    if (!child) continue;
    const childBlock = emitNode(child, {
      ...childEnvBase,
      index: i + 1
    });
    if (childBlock) parts.push(childBlock);
  }

  // When this heading sits under a list item, indent the whole block
  let block = parts.join('\n');
  if (env.parentIsList && env.listDepth > 0) {
    block = indentBlock(block, env.listDepth, env.ctx);
  }
  return block;
}

/**
 * Container as list item: `- Title` / `1. Title` + indented body/children.
 */
function emitListContainer(node, listType, content, kids, env) {
  const title = String(node.title ?? '');
  const bullet =
    listType === 'ol' ? `${env.index}. ` : '- ';
  const headLine = title ? `${bullet}${title}` : bullet.trimEnd();

  // Indent for this list item line relative to parent list depth
  const linePad = env.ctx.unit.repeat(env.listDepth);
  const parts = [`${linePad}${headLine}`];

  const innerListDepth = env.listDepth + 1;
  const childEnvBase = {
    ctx: env.ctx,
    depth: env.depth + 1,
    listDepth: innerListDepth,
    parentIsList: true
  };

  if (content) {
    parts.push(indentBlock(content, innerListDepth, env.ctx));
  }

  for (let i = 0; i < kids.length; i++) {
    const child = kids[i];
    if (!child) continue;
    const childBlock = emitNode(child, {
      ...childEnvBase,
      index: i + 1
    });
    if (childBlock) parts.push(childBlock);
  }

  return parts.join('\n');
}

/**
 * Explicit mdHeadingLevel if set; otherwise depth+1 (capped 1–6).
 * @param {MdAssemblyNode} node
 * @param {number} depth tree depth of this container (0 = root)
 */
function resolveHeadingLevel(node, depth) {
  const explicit = normalizeMdHeadingLevel(node.mdHeadingLevel);
  if (explicit != null) return explicit;
  const byDepth = Math.floor(depth) + 1;
  if (byDepth < 1) return 1;
  if (byDepth > 6) return 6;
  return byDepth;
}

/**
 * Prefix every line with "> " (blank lines become ">").
 * Free-form body text is not rewritten beyond the prefix.
 * @param {string} text
 */
export function asBlockquote(text) {
  return String(text)
    .split('\n')
    .map(line => (line.length > 0 ? `> ${line}` : '>'))
    .join('\n');
}

function indentBlock(text, depth, ctx) {
  if (!depth || depth < 1) return text ?? '';
  const pad = ctx.unit.repeat(depth);
  return String(text)
    .split('\n')
    .map(line => (line.length > 0 ? pad + line : line))
    .join('\n');
}
