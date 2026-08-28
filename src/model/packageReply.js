/**
 * Package reply contract — parse, persist last package/reply, no silent apply.
 *
 * Reply schema is version 1 (independent of project version 3).
 * Paste / Send store lastReply on the node; Accept writes title/content.
 */

import { getNode } from './hierarchy.js';
import { isDocumentLayerNode } from './layers.js';
import { buildPackage, previewPackage, EMPTY_PACKAGE_PREVIEW } from './packageText.js';

export const PACKAGE_REPLY_VERSION = 1;
export const STEERING_HEADING = '## Steering note';
export const PREVIOUS_ATTEMPT_HEADING = '## Previous attempt';
export const BLEED_REPROMPT =
  'Your previous reply was not valid JSON of the form { "version": 1, "nodeId", "title", "content", "notes" }. Reply with that object only.';

/**
 * @param {string} packageText
 * @param {unknown} steeringNote
 * @returns {string}
 */
export function appendSteeringNote(packageText, steeringNote) {
  const base = String(packageText || '');
  const note = String(steeringNote || '').trim();
  if (!note) return base;
  return `${base}\n\n${STEERING_HEADING}\n${note}`;
}

/**
 * Resend payload: last package + previous attempt + new steering note.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {unknown} steeringNote
 * @param {string} [fallbackPackage]
 * @returns {string}
 */
export function buildResendPayload(project, nodeId, steeringNote, fallbackPackage = '') {
  const node = nodeId ? getNode(project, nodeId) : null;
  const pkg =
    (node && typeof node.lastPackage === 'string' && node.lastPackage) ||
    fallbackPackage ||
    '';
  const prev = node && typeof node.lastReply === 'string' ? node.lastReply : '';
  let text = pkg;
  if (prev) text += `\n\n${PREVIOUS_ATTEMPT_HEADING}\n${prev}`;
  return appendSteeringNote(text, steeringNote);
}

/**
 * @param {string} packageText
 * @returns {string}
 */
export function appendBleedReprompt(packageText) {
  return `${String(packageText || '')}\n\n${BLEED_REPROMPT}`;
}

/**
 * Pull a JSON object out of model output (plain or fenced).
 * @param {string} raw
 * @returns {string|null}
 */
function extractJsonObject(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1].trim() : trimmed;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  return body.slice(start, end + 1);
}

/**
 * Parse a model reply into the locked schema.
 * @param {unknown} text
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   raw: string,
 *   reply?: {
 *     version: number,
 *     nodeId: string,
 *     title: string,
 *     content: string,
 *     notes: string
 *   }
 * }}
 */
export function parsePackageReply(text) {
  const raw = text == null ? '' : String(text);
  const jsonText = extractJsonObject(raw);
  if (!jsonText) {
    return { ok: false, reason: 'parse-failed', raw };
  }
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return { ok: false, reason: 'parse-failed', raw };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, reason: 'parse-failed', raw };
  }
  if (Number(data.version) !== PACKAGE_REPLY_VERSION) {
    return { ok: false, reason: 'parse-failed', raw };
  }
  if (typeof data.nodeId !== 'string' || !data.nodeId) {
    return { ok: false, reason: 'parse-failed', raw };
  }
  if (typeof data.title !== 'string' || typeof data.content !== 'string') {
    return { ok: false, reason: 'parse-failed', raw };
  }
  const notes = typeof data.notes === 'string' ? data.notes : '';
  return {
    ok: true,
    raw,
    reply: {
      version: PACKAGE_REPLY_VERSION,
      nodeId: data.nodeId,
      title: data.title,
      content: data.content,
      notes
    }
  };
}

/**
 * Store last package text on a document node.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {string} text
 * @returns {boolean}
 */
export function recordLastPackage(project, nodeId, text) {
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) return false;
  node.lastPackage = String(text ?? '');
  return true;
}

/**
 * Snapshot the current computed Package as last package text.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @returns {boolean}
 */
export function snapshotLastPackage(project, nodeId) {
  const built = buildPackage(project, nodeId);
  if (!built.ok) return false;
  return recordLastPackage(project, nodeId, built.text);
}

/**
 * Paste / receive a reply onto a document node. Never writes title/content.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {unknown} text
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   applied: boolean,
 *   raw?: string,
 *   reply?: object
 * }}
 */
export function receivePackageReply(project, nodeId, text) {
  if (!project || !nodeId) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  const parsed = parsePackageReply(text);
  node.lastReply = parsed.raw;
  if (!parsed.ok) {
    return {
      ok: false,
      reason: parsed.reason || 'parse-failed',
      applied: false,
      raw: node.lastReply
    };
  }
  if (parsed.reply.nodeId !== nodeId) {
    return {
      ok: false,
      reason: 'node-mismatch',
      applied: false,
      raw: node.lastReply,
      reply: parsed.reply
    };
  }
  node.pendingReview = true;
  return {
    ok: true,
    applied: false,
    raw: node.lastReply,
    reply: parsed.reply
  };
}

/**
 * Accept a pending reply onto the node. Writes title/content; does not lock.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ title?: string, content?: string }} [draft]
 */
export function applyPackageReply(project, nodeId, draft = {}) {
  if (!project || !nodeId) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  if (node.pendingReview !== true) {
    return { ok: false, reason: 'no-pending', applied: false };
  }
  const parsed = parsePackageReply(node.lastReply);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: parsed.reason || 'parse-failed',
      applied: false,
      raw: node.lastReply
    };
  }
  if (parsed.reply.nodeId !== nodeId) {
    return {
      ok: false,
      reason: 'node-mismatch',
      applied: false,
      raw: node.lastReply,
      reply: parsed.reply
    };
  }
  const title = draft.title != null ? String(draft.title) : parsed.reply.title;
  const content =
    draft.content != null ? String(draft.content) : parsed.reply.content;
  node.title = title;
  node.content = content;
  node.pendingReview = false;
  return {
    ok: true,
    applied: true,
    raw: node.lastReply,
    reply: parsed.reply
  };
}

/**
 * Reject a pending reply. Clears the flag; does not write title/content.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 */
export function rejectPackageReply(project, nodeId) {
  if (!project || !nodeId) {
    return { ok: false, reason: 'no-selection' };
  }
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) {
    return { ok: false, reason: 'no-selection' };
  }
  if (node.pendingReview !== true) {
    return { ok: false, reason: 'no-pending' };
  }
  node.pendingReview = false;
  return { ok: true, raw: node.lastReply };
}

/**
 * Package View tabs: current document-node selection plus pending reviews.
 * Dismissed pending tabs stay out of the strip until that node is selected.
 * @param {object} project
 * @param {string|null|undefined} selectedId
 * @param {Iterable<string>} [dismissedIds]
 * @returns {{ nodeId: string, title: string, pending: boolean }[]}
 */
export function listPackageTabs(project, selectedId, dismissedIds = []) {
  const tabs = [];
  if (!project || !Array.isArray(project.nodes)) return tabs;
  const dismissed = new Set(dismissedIds);
  const seen = new Set();

  const add = node => {
    if (!node || !isDocumentLayerNode(node) || seen.has(node.id)) return;
    seen.add(node.id);
    const title = (node.title || '').trim() || 'untitled';
    tabs.push({
      nodeId: node.id,
      title,
      pending: node.pendingReview === true
    });
  };

  const selected = selectedId ? getNode(project, selectedId) : null;
  if (selected) add(selected);

  for (const node of project.nodes) {
    if (node.pendingReview !== true) continue;
    if (dismissed.has(node.id) && node.id !== selectedId) continue;
    add(node);
  }
  return tabs;
}

/**
 * @param {object|null|undefined} node
 * @returns {{
 *   currentTitle: string,
 *   currentContent: string,
 *   proposedTitle: string,
 *   proposedContent: string,
 *   notes: string
 * }|null}
 */
export function readPendingReview(node) {
  if (!node || node.pendingReview !== true) return null;
  const parsed = parsePackageReply(node.lastReply);
  if (!parsed.ok) return null;
  return {
    currentTitle: node.title || '',
    currentContent: node.content || '',
    proposedTitle: parsed.reply.title,
    proposedContent: parsed.reply.content,
    notes: parsed.reply.notes
  };
}

/**
 * Package View body: computed preview plus last reply (raw fallback).
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @returns {{
 *   preview: string,
 *   lastReply: string,
 *   pendingReview: boolean,
 *   review: ReturnType<typeof readPendingReview>
 * }}
 */
export function packageViewBody(project, nodeId) {
  const preview = previewPackage(project, nodeId);
  const node = nodeId ? getNode(project, nodeId) : null;
  const pendingReview = !!(node && node.pendingReview === true);
  return {
    preview: preview.text || EMPTY_PACKAGE_PREVIEW,
    lastReply: node && typeof node.lastReply === 'string' ? node.lastReply : '',
    pendingReview,
    review: readPendingReview(node)
  };
}
