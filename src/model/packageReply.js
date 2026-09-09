/**
 * Package reply — tolerant body extract, persist last package/reply, no silent apply.
 *
 * Primary success is the raw section body. Mail Room addressing is the tab node.
 * Accept writes content only.
 */

import { getNode } from './hierarchy.js';
import { isDocumentLayerNode } from './layers.js';
import { normalizeDocumentType } from './documentStructure.js';
import { validateJson, validateYamlLite } from './validateOutput.js';
import {
  buildPackage,
  previewPackage,
  EMPTY_PACKAGE_PREVIEW,
  packageDocumentType,
  resolvePackageAttempt,
  rememberPackageSnapshot,
  PREVIOUS_OUTPUT_HEADING,
  TWEAK_HEADING
} from './packageText.js';

export { PREVIOUS_OUTPUT_HEADING, TWEAK_HEADING };
export const PACKAGE_REPLY_VERSION = 1;
export const STEERING_HEADING = TWEAK_HEADING;
export const PREVIOUS_ATTEMPT_HEADING = PREVIOUS_OUTPUT_HEADING;
export const BLEED_REPROMPT =
  'Your previous reply was not a replacement section body. Reply with the new section body only — no preamble, no JSON envelope, no fences around the whole answer.';

const ENVELOPE_KEYS = new Set(['content', 'nodeId', 'title', 'notes', 'version']);

/**
 * Last extracted section body for reprompt, or empty when extract failed.
 * Raw lastReply stays in the Last reply panel only.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @returns {string}
 */
export function extractedPreviousOutput(project, nodeId) {
  const node = getNode(project, nodeId);
  if (!node || typeof node.lastReply !== 'string' || !node.lastReply) return '';
  const parsed = parsePackageReply(node.lastReply, {
    documentType: packageDocumentType(project, nodeId)
  });
  return parsed.ok ? parsed.reply.content : '';
}

/**
 * Resend payload: rebuild 1–6 from the graph + stored Task, plus previous body + tweak.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {unknown} steeringNote
 * @param {string} [fallbackPackage]
 * @returns {string}
 */
export function buildResendPayload(project, nodeId, steeringNote, fallbackPackage = '') {
  const opts = resolvePackageAttempt(project, nodeId, {
    resend: true,
    steeringNote,
    previousOutput: extractedPreviousOutput(project, nodeId)
  });
  const built = buildPackage(project, nodeId, opts);
  if (built.ok) return built.text;
  return fallbackPackage || '';
}

/**
 * @param {string} packageText
 * @returns {string}
 */
export function appendBleedReprompt(packageText) {
  return `${String(packageText || '')}\n\n${BLEED_REPROMPT}`;
}

function parseJsonValue(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, value: null };
  }
}

/** Old reply envelope or `{"content":"..."}` wrap — not a JSON document body. */
function isEnvelopeOrContentWrap(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (typeof value.content !== 'string') return false;
  return Object.keys(value).every(k => ENVELOPE_KEYS.has(k));
}

function isWholeAnswerFence(text) {
  return /^```(?:[a-zA-Z0-9_+-]*)\s*\r?\n[\s\S]*\r?\n```\s*$/.test(text);
}

function wholeAnswerFenceBody(text) {
  const m = String(text || '').match(
    /^```(?:[a-zA-Z0-9_+-]*)\s*\r?\n([\s\S]*?)\r?\n```\s*$/
  );
  return m ? m[1].trim() : null;
}

/** Parse the entire reply (or a whole-answer fence) as JSON — never a substring slice. */
function parseWholeReplyJson(trimmed) {
  const direct = parseJsonValue(trimmed);
  if (direct.ok) return direct;
  const fenced = wholeAnswerFenceBody(trimmed);
  if (fenced) return parseJsonValue(fenced);
  return { ok: false, value: null };
}

function looksLikeEnvelopeJson(trimmed) {
  const parsed = parseWholeReplyJson(trimmed);
  return parsed.ok && isEnvelopeOrContentWrap(parsed.value);
}

function tryRawBody(trimmed, documentType) {
  if (!trimmed) return null;
  // Wrappers are later extract steps, not a clean raw body.
  if (isWholeAnswerFence(trimmed)) return null;
  if (looksLikeEnvelopeJson(trimmed)) return null;
  if (tryTitleLine(trimmed)) return null;
  if (stripOnePreamble(trimmed)) return null;

  if (documentType === 'json') {
    if (!validateJson(trimmed).ok) return null;
    return { content: trimmed, notes: '' };
  }
  if (documentType === 'yaml') {
    if (!validateYamlLite(trimmed).ok) return null;
    return { content: trimmed, notes: '' };
  }
  return { content: trimmed, notes: '' };
}

function tryContentWrap(trimmed) {
  const parsed = parseWholeReplyJson(trimmed);
  if (!parsed.ok || !isEnvelopeOrContentWrap(parsed.value)) return null;
  const notes =
    typeof parsed.value.notes === 'string' ? parsed.value.notes : '';
  return { content: parsed.value.content, notes };
}

function tryTitleLine(trimmed) {
  const m = trimmed.match(
    /^Title:\s*(.*)\r?\n(?:Body:\s*\r?\n)?([\s\S]*)$/i
  );
  if (!m) return null;
  const body = m[2].replace(/^\s+/, '').replace(/\s+$/, '');
  if (!body) return null;
  return { content: body, notes: '' };
}

function stripOnePreamble(text) {
  const think = text.match(/^<think\b[^>]*>[\s\S]*?<\/think>\s*/i);
  if (think) return text.slice(think[0].length).trim();

  const fence = text.match(
    /^```(?:[a-zA-Z0-9_+-]*)\s*\r?\n([\s\S]*?)\r?\n```\s*$/
  );
  if (fence) return fence[1].trim();

  const pre = text.match(
    /^(?:here(?:'s| is| you go)|sure|of course|okay|ok|certainly|absolutely)[^\n]{0,180}\r?\n(?:\s*\r?\n)*([\s\S]+)$/i
  );
  if (pre) return pre[1].trim();

  return null;
}

function extractBody(raw, documentType, stripped = false) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  const rawHit = tryRawBody(trimmed, documentType);
  if (rawHit && String(rawHit.content || '').trim()) return rawHit;

  const wrap = tryContentWrap(trimmed);
  if (wrap && String(wrap.content || '').trim()) return wrap;

  const titled = tryTitleLine(trimmed);
  if (titled && String(titled.content || '').trim()) return titled;

  if (!stripped) {
    const next = stripOnePreamble(trimmed);
    if (next && next !== trimmed) {
      return extractBody(next, documentType, true);
    }
  }
  return null;
}

/**
 * Parse a model reply into a section body. First clean hit wins.
 * @param {unknown} text
 * @param {{ documentType?: unknown }} [opts]
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   raw: string,
 *   reply?: { content: string, notes: string }
 * }}
 */
export function parsePackageReply(text, opts = {}) {
  const raw = text == null ? '' : String(text);
  const documentType = normalizeDocumentType(opts.documentType);
  const extracted = extractBody(raw, documentType);
  if (!extracted || !String(extracted.content || '').trim()) {
    return { ok: false, reason: 'parse-failed', raw };
  }
  return {
    ok: true,
    raw,
    reply: {
      content: extracted.content,
      notes: extracted.notes || ''
    }
  };
}

/**
 * Store last package text on a document node.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {string} text
 * @param {unknown} [task]
 * @returns {boolean}
 */
export function recordLastPackage(project, nodeId, text, task) {
  return rememberPackageSnapshot(project, nodeId, text, task);
}

/**
 * Snapshot the current computed Package as last package text.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ steeringNote?: unknown, resend?: boolean, task?: unknown, freezeTask?: boolean }} [extras]
 * @returns {boolean}
 */
export function snapshotLastPackage(project, nodeId, extras = {}) {
  const opts = resolvePackageAttempt(project, nodeId, extras);
  const built = buildPackage(project, nodeId, opts);
  if (!built.ok) return false;
  const freezeOpts =
    extras.freezeTask === undefined ? {} : { freezeTask: extras.freezeTask };
  return rememberPackageSnapshot(
    project,
    nodeId,
    built.text,
    extras.task != null ? String(extras.task) : opts.task,
    freezeOpts
  );
}

function parseForNode(project, nodeId, text) {
  return parsePackageReply(text, {
    documentType: packageDocumentType(project, nodeId)
  });
}

function clearPackageTask(node) {
  if (node && typeof node.lastPackageTask === 'string') {
    delete node.lastPackageTask;
  }
}

/**
 * Paste / receive a reply onto a document node. Never writes title/content.
 * Addressing is this node — model nodeId is ignored.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {unknown} text
 */
export function receivePackageReply(project, nodeId, text) {
  if (!project || !nodeId) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  const parsed = parseForNode(project, nodeId, text);
  node.lastReply = parsed.raw;
  if (!parsed.ok) {
    // Keep the Job awaiting review so raw stays in the panel.
    node.pendingReview = true;
    return {
      ok: false,
      reason: parsed.reason || 'parse-failed',
      applied: false,
      raw: node.lastReply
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
 * Accept a pending reply onto the node. Writes content only; does not lock.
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
  const parsed = parseForNode(project, nodeId, node.lastReply);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: parsed.reason || 'parse-failed',
      applied: false,
      raw: node.lastReply
    };
  }
  const content =
    draft.content != null ? String(draft.content) : parsed.reply.content;
  if (!String(content).trim()) {
    return {
      ok: false,
      reason: 'parse-failed',
      applied: false,
      raw: node.lastReply,
      reply: parsed.reply
    };
  }
  node.content = content;
  node.pendingReview = false;
  clearPackageTask(node);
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
  clearPackageTask(node);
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
 * @param {object} [project]
 * @returns {{
 *   currentTitle: string,
 *   currentContent: string,
 *   proposedTitle: string,
 *   proposedContent: string,
 *   notes: string
 * }|null}
 */
export function readPendingReview(node, project = null) {
  if (!node || node.pendingReview !== true) return null;
  const parsed = parsePackageReply(node.lastReply, {
    documentType: project ? packageDocumentType(project, node.id) : undefined
  });
  if (!parsed.ok) return null;
  return {
    currentTitle: node.title || '',
    currentContent: node.content || '',
    proposedTitle: node.title || '',
    proposedContent: parsed.reply.content,
    notes: parsed.reply.notes
  };
}

/**
 * Package View body: computed preview plus last reply (raw fallback).
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ steeringNote?: unknown, resend?: boolean }} [extras]
 */
export function packageViewBody(project, nodeId, extras = {}) {
  const node = nodeId ? getNode(project, nodeId) : null;
  const pendingReview = !!(node && node.pendingReview === true);
  const previewExtras = { ...extras };
  if (pendingReview || extras.resend === true) {
    previewExtras.resend = true;
    previewExtras.previousOutput = extractedPreviousOutput(project, nodeId);
  }
  const preview = previewPackage(project, nodeId, previewExtras);
  return {
    preview: preview.text || EMPTY_PACKAGE_PREVIEW,
    lastReply: node && typeof node.lastReply === 'string' ? node.lastReply : '',
    pendingReview,
    review: readPendingReview(node, project)
  };
}
