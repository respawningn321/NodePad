/**
 * Live mail transports (Ollama-compatible + optional frontier API).
 *
 * Project stores kind / model / base URL. API keys never live here —
 * the caller passes the app-settings key into send / test.
 */

import { buildPackage, resolvePackageAttempt, rememberPackageSnapshot } from './packageText.js';
import {
  receivePackageReply,
  appendBleedReprompt,
  extractedPreviousOutput
} from './packageReply.js';

export const TRANSPORT_NONE = 'none';
export const TRANSPORT_OLLAMA = 'ollama';
export const TRANSPORT_FRONTIER = 'frontier';

export const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

const KIND_SET = new Set([TRANSPORT_NONE, TRANSPORT_OLLAMA, TRANSPORT_FRONTIER]);

/**
 * @param {unknown} raw
 * @returns {{ kind: 'none'|'ollama'|'frontier', model: string, baseUrl: string }}
 */
export function normalizeTransport(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const kind = KIND_SET.has(src.kind) ? src.kind : TRANSPORT_NONE;
  return {
    kind,
    model: typeof src.model === 'string' ? src.model.trim() : '',
    baseUrl: typeof src.baseUrl === 'string' ? src.baseUrl.trim() : ''
  };
}

/**
 * @param {object|null|undefined} project
 */
export function readProjectTransport(project) {
  return normalizeTransport(project && project.transport);
}

/**
 * @param {object} project
 * @param {unknown} patch
 */
export function writeProjectTransport(project, patch) {
  if (!project) return normalizeTransport(null);
  const next = normalizeTransport({ ...readProjectTransport(project), ...patch });
  project.transport = next;
  return next;
}

/**
 * True when Package View should offer Send to model.
 * Frontier key stays in app settings; endpoint is enough to show Send.
 * @param {unknown} transport
 */
export function isLiveTransportConfigured(transport) {
  const t = normalizeTransport(transport);
  if (t.kind === TRANSPORT_OLLAMA) return t.model !== '';
  if (t.kind === TRANSPORT_FRONTIER) return t.baseUrl !== '';
  return false;
}

/**
 * True when Settings can offer Test connection (Ollama does not need a model).
 * @param {unknown} transport
 */
export function canTestTransport(transport) {
  const t = normalizeTransport(transport);
  if (t.kind === TRANSPORT_OLLAMA) return true;
  if (t.kind === TRANSPORT_FRONTIER) return t.baseUrl !== '';
  return false;
}

function ollamaBase(transport) {
  return (transport.baseUrl || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, '');
}

function frontierChatUrl(baseUrl) {
  const trimmed = String(baseUrl || '').replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  return `${trimmed}/chat/completions`;
}

function resolveFetch(deps) {
  if (deps && typeof deps.fetch === 'function') return deps.fetch;
  if (typeof fetch === 'function') return fetch;
  return null;
}

async function readResponseText(res) {
  if (!res) return '';
  if (typeof res.json === 'function') {
    try {
      const data = await res.json();
      if (typeof data?.message?.content === 'string') return data.message.content;
      const choice = data?.choices && data.choices[0];
      if (choice && typeof choice.message?.content === 'string') {
        return choice.message.content;
      }
      if (typeof data?.response === 'string') return data.response;
      if (typeof data === 'string') return data;
    } catch {
      /* fall through */
    }
  }
  if (typeof res.text === 'function') {
    try {
      return await res.text();
    } catch {
      return '';
    }
  }
  return '';
}

/**
 * POST the package text to the configured live transport.
 * @param {{
 *   transport: { kind: string, model: string, baseUrl: string },
 *   packageText: string,
 *   apiKey?: string,
 *   fetch?: Function
 * }} opts
 * @returns {Promise<{ ok: boolean, reason?: string, text?: string }>}
 */
export async function sendPackage(opts) {
  const transport = normalizeTransport(opts && opts.transport);
  if (!isLiveTransportConfigured(transport)) {
    return { ok: false, reason: 'not-configured' };
  }
  const fetchFn = resolveFetch(opts);
  if (!fetchFn) return { ok: false, reason: 'send-failed' };
  const packageText = opts && opts.packageText != null ? String(opts.packageText) : '';

  try {
    if (transport.kind === TRANSPORT_OLLAMA) {
      const res = await fetchFn(`${ollamaBase(transport)}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: transport.model,
          stream: false,
          messages: [{ role: 'user', content: packageText }]
        })
      });
      if (!res || res.ok === false) return { ok: false, reason: 'send-failed' };
      return { ok: true, text: await readResponseText(res) };
    }

    const url = frontierChatUrl(transport.baseUrl);
    const headers = { 'Content-Type': 'application/json' };
    const apiKey = opts && typeof opts.apiKey === 'string' ? opts.apiKey : '';
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: transport.model || 'default',
        messages: [{ role: 'user', content: packageText }]
      })
    });
    if (!res || res.ok === false) return { ok: false, reason: 'send-failed' };
    return { ok: true, text: await readResponseText(res) };
  } catch {
    return { ok: false, reason: 'send-failed' };
  }
}

/**
 * Build the node's Package, send it, persist last package + last reply.
 * Does not write title/content. First extract failure re-prompts once, then raw.
 * Copy and Send use the same built string for the same attempt.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ fetch?: Function, apiKey?: string, steeringNote?: string, resend?: boolean }} [deps]
 */
export async function sendNodePackage(project, nodeId, deps = {}) {
  const transport = readProjectTransport(project);
  if (!isLiveTransportConfigured(transport)) {
    return { ok: false, reason: 'not-configured' };
  }
  const opts = resolvePackageAttempt(project, nodeId, {
    steeringNote: deps.steeringNote,
    resend: deps.resend === true,
    previousOutput: extractedPreviousOutput(project, nodeId)
  });
  const built = buildPackage(project, nodeId, opts);
  if (!built.ok) {
    return { ok: false, reason: built.reason || 'no-selection' };
  }
  const packageText = built.text;
  const sent = await sendPackage({
    transport,
    packageText,
    apiKey: deps.apiKey,
    fetch: deps.fetch
  });
  if (!sent.ok) return sent;
  let received = receivePackageReply(project, nodeId, sent.text);
  rememberPackageSnapshot(project, nodeId, built.text, opts.task, {
    freezeTask: true
  });
  if (!received.ok && received.reason === 'parse-failed') {
    const again = await sendPackage({
      transport,
      packageText: appendBleedReprompt(packageText),
      apiKey: deps.apiKey,
      fetch: deps.fetch
    });
    if (again.ok) {
      received = receivePackageReply(project, nodeId, again.text);
    }
    return {
      ok: true,
      text: packageText,
      received,
      bled: true
    };
  }
  return {
    ok: true,
    text: packageText,
    received
  };
}

/**
 * Ping the configured transport.
 * @param {unknown} transport
 * @param {{ fetch?: Function, apiKey?: string }} [deps]
 */
export async function testTransportConnection(transport, deps = {}) {
  const t = normalizeTransport(transport);
  if (!canTestTransport(t)) {
    return { ok: false, reason: 'not-configured' };
  }
  const fetchFn = resolveFetch(deps);
  if (!fetchFn) return { ok: false, reason: 'send-failed' };

  try {
    if (t.kind === TRANSPORT_OLLAMA) {
      const res = await fetchFn(`${ollamaBase(t)}/api/tags`, { method: 'GET' });
      if (!res || res.ok === false) return { ok: false, reason: 'send-failed' };
      return { ok: true };
    }
    const ping = await sendPackage({
      transport: t,
      packageText: 'ping',
      apiKey: deps.apiKey,
      fetch: fetchFn
    });
    return ping.ok ? { ok: true } : ping;
  } catch {
    return { ok: false, reason: 'send-failed' };
  }
}
