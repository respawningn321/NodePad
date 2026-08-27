/**
 * Package reply contract — parse, persist last package/reply, no silent apply.
 *
 * Reply schema is version 1 (independent of project version 3).
 * Paste / Send store lastReply on the node; Accept (0.2.6 #02) writes title/content.
 */

import { getNode } from './hierarchy.js';
import { isDocumentLayerNode } from './layers.js';
import { buildPackage, previewPackage, EMPTY_PACKAGE_PREVIEW } from './packageText.js';

export const PACKAGE_REPLY_VERSION = 1;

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
 * Package View body: computed preview plus last reply (raw fallback).
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @returns {{ preview: string, lastReply: string }}
 */
export function packageViewBody(project, nodeId) {
  const preview = previewPackage(project, nodeId);
  const node = nodeId ? getNode(project, nodeId) : null;
  return {
    preview: preview.text || EMPTY_PACKAGE_PREVIEW,
    lastReply: node && typeof node.lastReply === 'string' ? node.lastReply : ''
  };
}
