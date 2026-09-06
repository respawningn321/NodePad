/**
 * Document View slots — annotated emit vocabulary plus writeback.
 *
 * Translators yield chrome / title / body segments. assemble() joins them.
 * This module owns the segment helpers, highlight owners, Dual-path field
 * rebuild, and applySlotWrite. Views paint and forward text.
 *
 * See Decisions §8 and ADR-0001 (annotated emit, not a format-sensitive tree).
 */

import { emitDocument } from './assembler.js';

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

/**
 * Dual-path inverse of emit split: join writable slot pieces with newlines.
 * Empty pieces are kept so splitNonEmptyLines remains the empty-line policy.
 * @param {Iterable<unknown>|null|undefined} texts
 * @returns {string}
 */
export function joinSlotFieldTexts(texts) {
  if (!texts) return '';
  return [...texts].map(t => String(t ?? '')).join('\n');
}

/**
 * Rebuild a node field from Dual-path slot pieces (inverse of emit split).
 * @param {object} node
 * @param {string} field
 * @param {Iterable<unknown>|null|undefined} texts
 * @returns {boolean}
 */
export function applySlotFieldFromTexts(node, field, texts) {
  return applySlotWrite(node, field, joinSlotFieldTexts(texts));
}

/**
 * @param {DocumentSegment|null|undefined} seg
 * @returns {boolean}
 */
export function isWritableSegment(seg) {
  if (!seg) return false;
  if (seg.kind !== 'title' && seg.kind !== 'body') return false;
  return seg.field === 'title' || seg.field === 'content';
}

/**
 * Write a Document View slot onto a node. Title/body only — never
 * create, delete, or reparent.
 *
 * @param {object} node
 * @param {string} field
 * @param {unknown} text
 * @returns {boolean}
 */
export function applySlotWrite(node, field, text) {
  if (!node || typeof node !== 'object') return false;
  const value = String(text ?? '');
  if (field === 'title') {
    node.title = value;
    return true;
  }
  if (field === 'content' || field === 'body') {
    node.content = value;
    return true;
  }
  return false;
}

/**
 * Highlight owner for each slot segment. Title + body of one node (and the
 * chrome between them, plus glued heading/comment marks) share an id so
 * Document View can ring the whole node, not each line.
 *
 * @param {DocumentSegment[]} slots
 * @returns {(string|null)[]}
 */
export function slotHighlightOwners(slots) {
  const list = Array.isArray(slots) ? slots : [];
  const owners = list.map(s => (s && s.nodeId) || null);

  for (let i = 0; i < list.length; i++) {
    if (owners[i]) continue;
    let prev = null;
    let next = null;
    for (let j = i - 1; j >= 0; j--) {
      if (owners[j]) {
        prev = owners[j];
        break;
      }
    }
    for (let j = i + 1; j < list.length; j++) {
      if (owners[j]) {
        next = owners[j];
        break;
      }
    }
    if (prev && prev === next) owners[i] = prev;
  }

  for (let i = 0; i < list.length; i++) {
    if (owners[i] || !list[i] || list[i].kind !== 'chrome') continue;
    const role = list[i].role;
    const text = list[i].text || '';
    let next = null;
    let nextKind = null;
    for (let j = i + 1; j < list.length; j++) {
      if (list[j] && list[j].nodeId) {
        next = list[j].nodeId;
        nextKind = list[j].kind;
        break;
      }
      if (owners[j]) break;
    }
    if (!next) continue;
    const glueToTitle =
      nextKind === 'title' &&
      (text === '"' ||
        text === '> ' ||
        /^#{1,6} $/.test(text) ||
        text === '// ' ||
        text === '//' ||
        text === '# ' ||
        text === '/* ' ||
        text === '<!-- ');
    if (role === 'comment-prefix' || glueToTitle) owners[i] = next;
  }

  for (let i = 0; i < list.length; i++) {
    if (owners[i] || !list[i] || list[i].role !== 'comment-suffix') continue;
    for (let j = i - 1; j >= 0; j--) {
      if (owners[j]) {
        owners[i] = owners[j];
        break;
      }
    }
  }

  return owners;
}

/**
 * Slot segments for the Active Head's Active path — the same Dual-path emit
 * assemble() joins.
 *
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts]
 * @returns {DocumentSegment[]}
 */
export function buildDocumentSlots(project, opts = {}) {
  if (!project) return [];
  return emitDocument(project, opts);
}
