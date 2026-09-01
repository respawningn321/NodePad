/**
 * Document leave-app export — pure assembly adapter + download/save.
 *
 * Export is distinct from Save project (graph JSON). It consumes the same
 * assemble() pipeline as Document View for the Active Head.
 */

import { assemble } from './assembler.js';
import { getNode } from './hierarchy.js';
import { sanitizeFileBase } from './fileStore.js';
import {
  normalizeCodeLanguage,
  readCodeLanguage,
  normalizeDocumentType
} from './documentStructure.js';

/** @typedef {'plain'|'json'|'yaml'|'markdown'|'code'} DocumentType */

/**
 * File extension for a Head document type (including leading dot).
 * Code follows `codeLanguage` (js / html / css / py).
 * @param {unknown} documentType
 * @param {unknown} [codeLanguage]
 * @returns {string}
 */
export function extensionForDocumentType(documentType, codeLanguage) {
  const t = normalizeDocumentType(documentType);
  switch (t) {
    case 'json':
      return '.json';
    case 'yaml':
      return '.yaml';
    case 'markdown':
      return '.md';
    case 'code':
      switch (normalizeCodeLanguage(codeLanguage)) {
        case 'html':
          return '.html';
        case 'css':
          return '.css';
        case 'python':
          return '.py';
        default:
          return '.js';
      }
    case 'plain':
    default:
      return '.txt';
  }
}

/**
 * MIME type for a Head document type.
 * @param {unknown} documentType
 * @param {unknown} [codeLanguage]
 * @returns {string}
 */
export function mimeTypeForDocumentType(documentType, codeLanguage) {
  const t = normalizeDocumentType(documentType);
  switch (t) {
    case 'json':
      return 'application/json';
    case 'yaml':
      return 'text/yaml';
    case 'markdown':
      return 'text/markdown';
    case 'code':
      switch (normalizeCodeLanguage(codeLanguage)) {
        case 'html':
          return 'text/html';
        case 'css':
          return 'text/css';
        case 'python':
          return 'text/x-python';
        default:
          return 'text/javascript';
      }
    case 'plain':
    default:
      return 'text/plain';
  }
}

/**
 * Sensible default base name (no extension) from project name and/or Head title.
 * @param {object} project
 * @param {object|null|undefined} head
 * @returns {string}
 */
export function suggestedDocumentBaseName(project, head) {
  const projectName = (project?.name || '').trim();
  const headTitle = (head?.title || '').trim();
  const projectBase = sanitizeFileBase(projectName || 'untitled');
  const headBase = headTitle ? sanitizeFileBase(headTitle) : '';

  if (headBase && projectBase && projectBase !== 'untitled') {
    // Avoid "MyDoc-MyDoc" when names match
    if (projectBase.toLowerCase() === headBase.toLowerCase()) {
      return projectBase;
    }
    return `${projectBase}-${headBase}`;
  }
  if (headBase) return headBase;
  return projectBase;
}

/**
 * Build export payload for the Active Head. Body matches Document View assembly.
 *
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts]
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   text: string,
 *   fileName: string,
 *   mimeType: string,
 *   documentType: DocumentType,
 *   hasActiveHead: boolean
 * }}
 */
export function buildDocumentExport(project, opts = {}) {
  const head = project?.activeHeadId
    ? getNode(project, project.activeHeadId)
    : null;
  const hasActiveHead = !!(head && head.isHead);
  const documentType = normalizeDocumentType(head?.documentType);
  const codeLanguage = readCodeLanguage(head);
  const ext = extensionForDocumentType(documentType, codeLanguage);
  const base = suggestedDocumentBaseName(project, head);
  const fileName = base.endsWith(ext) ? base : base + ext;
  const mimeType = mimeTypeForDocumentType(documentType, codeLanguage);

  if (!hasActiveHead) {
    return {
      ok: false,
      reason: 'no-active-head',
      text: '',
      fileName,
      mimeType,
      documentType,
      hasActiveHead: false
    };
  }

  const text = assemble(project, opts);
  return {
    ok: true,
    text,
    fileName,
    mimeType,
    documentType,
    hasActiveHead: true
  };
}

/**
 * Write plain text to a file via Save picker, or browser download fallback.
 * Does not touch project file binding / Save project path.
 *
 * @param {{ text: string, fileName: string, mimeType?: string }} payload
 * @returns {Promise<{ method: 'save-picker'|'download', fileName: string }>}
 */
export async function exportTextToDisk(payload) {
  const text = payload?.text ?? '';
  const fileName = payload?.fileName || 'document.txt';
  const mimeType = payload?.mimeType || 'text/plain';
  const extMatch = fileName.match(/(\.[a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1] : '.txt';

  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: 'Document',
            accept: { [mimeType]: [ext] }
          }
        ]
      });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
      return {
        method: 'save-picker',
        fileName: handle.name || fileName
      };
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      console.warn('document export picker failed, falling back to download', err);
    }
  }

  return downloadTextFallback(text, fileName, mimeType);
}

/**
 * Browser download of text (works without File System Access API).
 * @param {string} text
 * @param {string} fileName
 * @param {string} [mimeType]
 * @returns {{ method: 'download', fileName: string }}
 */
export function downloadTextFallback(text, fileName, mimeType = 'text/plain') {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { method: 'download', fileName };
}

/**
 * Export Active Head assembly to a real file.
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts]
 * @returns {Promise<{
 *   ok: boolean,
 *   reason?: string,
 *   method?: 'save-picker'|'download',
 *   fileName?: string,
 *   text?: string
 * }>}
 */
export async function exportActiveDocument(project, opts = {}) {
  const built = buildDocumentExport(project, opts);
  if (!built.ok) {
    return { ok: false, reason: built.reason || 'export-failed' };
  }
  const result = await exportTextToDisk({
    text: built.text,
    fileName: built.fileName,
    mimeType: built.mimeType
  });
  return {
    ok: true,
    method: result.method,
    fileName: result.fileName,
    text: built.text
  };
}

/**
 * Copy plain text to the system clipboard.
 * Prefers Clipboard API writeText (text/plain); falls back to execCommand.
 *
 * @param {string} text
 * @returns {Promise<{ ok: boolean, method?: 'clipboard-api'|'execCommand', reason?: string }>}
 */
export async function copyTextToClipboard(text) {
  const value = text == null ? '' : String(text);

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(value);
      return { ok: true, method: 'clipboard-api' };
    } catch {
      // Fall through to execCommand (permissions / insecure context)
    }
  }

  if (typeof document === 'undefined') {
    return { ok: false, reason: 'copy-unavailable' };
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok =
      typeof document.execCommand === 'function' &&
      document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) return { ok: true, method: 'execCommand' };
    return { ok: false, reason: 'copy-failed' };
  } catch {
    return { ok: false, reason: 'copy-failed' };
  }
}

/**
 * Copy Active Head assembly to clipboard as plain text.
 * Same body as Document View / export (assemble pipeline).
 *
 * @param {object} project
 * @param {{ reachable?: Set<string> }} [opts]
 * @returns {Promise<{
 *   ok: boolean,
 *   reason?: string,
 *   method?: 'clipboard-api'|'execCommand',
 *   text?: string
 * }>}
 */
export async function copyActiveDocument(project, opts = {}) {
  const built = buildDocumentExport(project, opts);
  if (!built.ok) {
    return { ok: false, reason: built.reason || 'copy-failed' };
  }
  const result = await copyTextToClipboard(built.text);
  if (!result.ok) {
    return { ok: false, reason: result.reason || 'copy-failed' };
  }
  return {
    ok: true,
    method: result.method,
    text: built.text
  };
}
