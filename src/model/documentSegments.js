/**
 * Annotated Document View emit — chrome + writable title + writable body.
 *
 * Translators yield these segments. assemble() is their join. Document View
 * slots consume the same array. Not a format-sensitive document tree.
 */

/** @typedef {'chrome'|'title'|'body'} SlotKind */

/**
 * @typedef {object} DocumentSegment
 * @property {SlotKind} kind
 * @property {string} text
 * @property {string} [nodeId]
 * @property {'title'|'content'} [field]
 * @property {string} [placeholder]
 * @property {string} [role]
 */

/**
 * Assembled Document View text is the join of emit segments.
 * @param {DocumentSegment[]|null|undefined} segments
 * @returns {string}
 */
export function joinDocumentSegments(segments) {
  if (!segments || segments.length === 0) return '';
  let out = '';
  for (const seg of segments) {
    if (seg && seg.text != null) out += String(seg.text);
  }
  return out;
}

/**
 * @param {DocumentSegment[]} out
 * @param {unknown} text
 * @param {object} [extra]
 */
export function pushChrome(out, text, extra = {}) {
  if (text == null || text === '') return;
  out.push({ kind: 'chrome', text: String(text), ...extra });
}

/**
 * @param {DocumentSegment[]} out
 * @param {object} node
 * @param {object} [extra]
 */
export function pushTitle(out, node, extra = {}) {
  if (!node || !node.id) return;
  const { text, ...rest } = extra;
  out.push({
    kind: 'title',
    field: 'title',
    nodeId: node.id,
    text: text != null ? String(text) : String(node.title ?? ''),
    ...rest
  });
}

/**
 * @param {DocumentSegment[]} out
 * @param {object} node
 * @param {object} [extra]
 */
export function pushBody(out, node, extra = {}) {
  if (!node || !node.id) return;
  const { text, placeholder, ...rest } = extra;
  out.push({
    kind: 'body',
    field: 'content',
    nodeId: node.id,
    text: text != null ? String(text) : String(node.content ?? ''),
    placeholder: placeholder != null ? placeholder : '',
    ...rest
  });
}
