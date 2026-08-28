/**
 * Head / Document View / Dual-path structure commands.
 *
 * Session framing (undo + autosave) around:
 * - Head activation, tabs, create Head
 * - Head assembly settings (spacing, indent, document type, JSON layout, …)
 * - Dual-path Structure controls via documentStructure.js (not a parallel flag forest)
 * - Side panel flags (Document View / Package View)
 * - Context layer / Show plans visibility
 * - Package View paste / send / Accept / Reject / Resend (mail memory on the node)
 */

import {
  snapToGrid,
  getSidePanel,
  writeSidePanel,
  SIDE_PANEL_HIDDEN,
  SIDE_PANEL_DOCUMENT,
  SIDE_PANEL_PACKAGE
} from '../model/project.js';
import { createHeadNode } from '../model/node.js';
import { isContextLayerNode } from '../model/layers.js';
import {
  assemble,
  getReachableNodes,
  resolveHeadAssemblySettings,
  ensureHeadSettings,
  normalizeDocumentType,
  DEFAULT_INDENT_SIZE
} from '../model/assembler.js';
import {
  applyJsonIsArray,
  applyToggleJsonIsArray,
  applyYamlIsSequence,
  applyToggleYamlIsSequence,
  applyTitleType,
  applyContentType,
  applyContainerType,
  applyPlainEmitHeading,
  applyCodeLanguage,
  normalizeCodeLanguage,
  readJsonIsArray,
  readYamlIsSequence,
  readTitleType,
  readContentType,
  readContainerType,
  readPlainEmitHeading,
  readCodeLanguage,
  ensureNodeSettings as ensureNodeSettingsDomain
} from '../model/documentStructure.js';
import { applySlotWrite } from '../model/documentSlots.js';
import {
  receivePackageReply,
  snapshotLastPackage,
  applyPackageReply,
  rejectPackageReply,
  listPackageTabs
} from '../model/packageReply.js';
import {
  writeProjectTransport,
  sendNodePackage
} from '../model/mailTransport.js';
import {
  getProject,
  getSelected,
  pushUndo,
  scheduleAutosave,
  applySelectionAfterCommand,
  filterSelection
} from './store.js';

function ensureOpenTabIds() {
  const project = getProject();
  if (!Array.isArray(project.openTabIds)) project.openTabIds = [];
}

/** Keep openTabIds limited to existing Head nodes. @internal graph delete */
export function pruneOpenTabs() {
  const project = getProject();
  ensureOpenTabIds();
  const headIds = new Set(project.nodes.filter(n => n.isHead).map(n => n.id));
  project.openTabIds = project.openTabIds.filter(id => headIds.has(id));
}

/**
 * Add a Head id to the Document View tab list (no-op if already open).
 * Does not change activeHeadId by itself.
 */
export function openTab(headId) {
  const project = getProject();
  if (!headId) return false;
  const node = project.nodes.find(n => n.id === headId);
  if (!node || !node.isHead) return false;
  ensureOpenTabIds();
  if (!project.openTabIds.includes(headId)) {
    project.openTabIds.push(headId);
    scheduleAutosave();
  }
  return true;
}

/**
 * Close a Document View tab. Head stays on the canvas.
 * If the closed tab was active, activate another open tab (or null).
 */
export function closeTab(headId) {
  const project = getProject();
  if (!headId) return false;
  ensureOpenTabIds();
  const idx = project.openTabIds.indexOf(headId);
  if (idx < 0) return false;
  pushUndo();
  project.openTabIds.splice(idx, 1);
  if (project.activeHeadId === headId) {
    const next =
      project.openTabIds[idx] ||
      project.openTabIds[idx - 1] ||
      project.openTabIds[project.openTabIds.length - 1] ||
      null;
    project.activeHeadId = next;
  }
  scheduleAutosave();
  return true;
}

/**
 * Set the active assembly root. Only existing Heads (isHead) may be activated.
 * Does NOT promote content nodes to Head (1.2b: no promote-to-Head).
 * Also opens a Document View tab for that Head (1.3).
 */
export function doSetActiveHead(nodeId) {
  const project = getProject();
  if (!nodeId) return false;
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node || !node.isHead) return false;

  ensureOpenTabIds();
  const alreadyActive = project.activeHeadId === nodeId;
  const alreadyOpen = project.openTabIds.includes(nodeId);
  if (alreadyActive && alreadyOpen) return true;

  pushUndo();
  project.activeHeadId = nodeId;
  if (!project.openTabIds.includes(nodeId)) {
    project.openTabIds.push(nodeId);
  }
  scheduleAutosave();
  return true;
}

/**
 * @deprecated Promote-to-Head removed in 1.2b. Use doSetActiveHead / doCreateHead.
 * Kept as alias that only activates existing Heads (never promotes).
 */
export function doSetHead(nodeId) {
  return doSetActiveHead(nodeId);
}

/**
 * Create a new Head (pure config) at canvas position — "New Head / New File".
 * Makes it active and opens a Document View tab by default.
 */
export function doCreateHead(x, y, title = '', makeActive = true) {
  const project = getProject();
  pushUndo();
  const sx = snapToGrid(x);
  const sy = snapToGrid(y);
  const node = createHeadNode(project, sx, sy, title, makeActive);
  ensureOpenTabIds();
  if (!project.openTabIds.includes(node.id)) {
    project.openTabIds.push(node.id);
  }
  if (makeActive || !project.activeHeadId) {
    project.activeHeadId = node.id;
  }
  applySelectionAfterCommand([node.id]);
  scheduleAutosave();
  return node;
}

/** Alias used by some UI call sites */
export function addHead(x, y, title = '') {
  return doCreateHead(x, y, title, true);
}

/** Update node title/content from canvas or Document View slots */
export function updateNodeField(nodeId, field, value) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!applySlotWrite(node, field, value)) return;
  scheduleAutosave();
}

/**
 * Document View spacing for a Head (plain structure settings).
 * @param {'single'|'double'} mode
 * @param {string|null} [headId] defaults to active Head
 */
export function setCodeSpacing(mode, headId = null) {
  const project = getProject();
  const next = mode === 'single' ? 'single' : 'double';
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (head && head.isHead) {
    const settings = ensureHeadSettings(head);
    if (settings.codeSpacing === next) {
      // Still mirror project-level for migration compatibility
      if (id === project.activeHeadId) project.codeSpacing = next;
      return next;
    }
    pushUndo();
    settings.codeSpacing = next;
    if (id === project.activeHeadId) project.codeSpacing = next;
    scheduleAutosave();
    return next;
  }
  // No Head: fall back to project-level only
  if (project.codeSpacing === next) return project.codeSpacing;
  pushUndo();
  project.codeSpacing = next;
  scheduleAutosave();
  return project.codeSpacing;
}

/**
 * Spacing for a Head (or active Head / project fallback).
 * @param {string|null} [headId]
 */
export function getCodeSpacing(headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  return resolveHeadAssemblySettings(project, head).codeSpacing;
}

/**
 * Indent size (spaces per hierarchy level) for plain assembly.
 * @param {number} size
 * @param {string|null} [headId] defaults to active Head
 */
export function setIndentSize(size, headId = null) {
  const project = getProject();
  const n = Number(size);
  const next =
    Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_INDENT_SIZE;
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;
  const settings = ensureHeadSettings(head);
  if (settings.indentSize === next) return next;
  pushUndo();
  settings.indentSize = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {number}
 */
export function getIndentSize(headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  return resolveHeadAssemblySettings(project, head).indentSize;
}

/**
 * Full plain-structure settings for a Head (spacing + indent + indent help).
 * @param {string|null} [headId]
 */
export function getHeadAssemblySettings(headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  return resolveHeadAssemblySettings(project, head);
}

/**
 * Set Head document type (plain | json | yaml | markdown | code).
 * @param {string} documentType
 * @param {string|null} [headId] defaults to active Head
 * @returns {string|null} normalized type, or null if no Head
 */
export function setDocumentType(documentType, headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;

  const next = normalizeDocumentType(documentType);
  if (head.documentType === next) return next;
  pushUndo();
  head.documentType = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {string}
 */
export function getDocumentType(headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head) return 'plain';
  return normalizeDocumentType(head.documentType);
}

/**
 * Opt-in Plain Text first-line indent help (ticket 3.6).
 * @param {boolean} enabled
 * @param {string|null} [headId]
 * @returns {boolean|null}
 */
export function setPlainIndentHelp(enabled, headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;
  const next = enabled === true;
  const settings = ensureHeadSettings(head);
  if (settings.plainIndentHelp === next) return next;
  pushUndo();
  settings.plainIndentHelp = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {boolean}
 */
export function getPlainIndentHelp(headId = null) {
  return getHeadAssemblySettings(headId).plainIndentHelp === true;
}

/**
 * JSON layout for a Head: pretty (multi-line) or compact (single-line).
 * @param {'pretty'|'compact'} layout
 * @param {string|null} [headId]
 * @returns {'pretty'|'compact'|null}
 */
export function setJsonLayout(layout, headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;
  const next =
    String(layout || '').toLowerCase() === 'compact' ? 'compact' : 'pretty';
  const settings = ensureHeadSettings(head);
  if (settings.jsonLayout === next) return next;
  pushUndo();
  settings.jsonLayout = next;
  scheduleAutosave();
  return next;
}

/**
 * @param {string|null} [headId]
 * @returns {'pretty'|'compact'}
 */
export function getJsonLayout(headId = null) {
  return getHeadAssemblySettings(headId).jsonLayout === 'compact'
    ? 'compact'
    : 'pretty';
}

/**
 * Code language for a Head (javascript | html | css | python).
 * @param {unknown} language
 * @param {string|null} [headId]
 * @returns {string|null}
 */
export function setCodeLanguage(language, headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  if (!head || !head.isHead) return null;
  const next = normalizeCodeLanguage(language);
  if (readCodeLanguage(head) === next) return next;
  pushUndo();
  const result = applyCodeLanguage(head, next);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string|null} [headId]
 * @returns {string}
 */
export function getCodeLanguage(headId = null) {
  const project = getProject();
  const id = headId || project.activeHeadId;
  const head = id ? project.nodes.find(n => n.id === id) : null;
  return readCodeLanguage(head);
}

/**
 * Ensure node.settings object exists (in-place).
 * @param {object} node
 */
export function ensureNodeSettings(node) {
  return ensureNodeSettingsDomain(node);
}

/**
 * Toggle JSON object {} ↔ array [] on a node.
 * Domain write in documentStructure; session wires undo/autosave.
 * @param {string} nodeId
 * @returns {boolean|null}
 */
export function toggleJsonIsArray(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  pushUndo();
  const result = applyToggleJsonIsArray(node);
  scheduleAutosave();
  return result.value;
}

/**
 * Set JSON array flag explicitly.
 * @param {string} nodeId
 * @param {boolean} isArray
 * @returns {boolean|null}
 */
export function setJsonIsArray(nodeId, isArray) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const next = isArray === true;
  if (readJsonIsArray(node) === next) return next;
  pushUndo();
  const result = applyJsonIsArray(node, next);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string} nodeId
 * @returns {boolean}
 */
export function getJsonIsArray(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  return readJsonIsArray(node);
}

/**
 * Toggle YAML mapping ↔ sequence on a node.
 * @param {string} nodeId
 * @returns {boolean|null}
 */
export function toggleYamlIsSequence(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  pushUndo();
  const result = applyToggleYamlIsSequence(node);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string} nodeId
 * @param {boolean} isSequence
 * @returns {boolean|null}
 */
export function setYamlIsSequence(nodeId, isSequence) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const next = isSequence === true;
  if (readYamlIsSequence(node) === next) return next;
  pushUndo();
  const result = applyYamlIsSequence(node, next);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string} nodeId
 * @returns {boolean}
 */
export function getYamlIsSequence(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  return readYamlIsSequence(node);
}

/**
 * Set Markdown titleType on a node (independent of contentType).
 * @param {string} nodeId
 * @param {string} titleType
 * @returns {string|null}
 */
export function setTitleType(nodeId, titleType) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const probe = applyTitleType({ titleType: node.titleType }, titleType);
  if (!probe.changed) return probe.value;
  pushUndo();
  const result = applyTitleType(node, titleType);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string} nodeId
 * @returns {string}
 */
export function getTitleType(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  return readTitleType(node);
}

/**
 * Set Markdown contentType on a node (independent of titleType).
 * @param {string} nodeId
 * @param {string} contentType
 * @returns {string|null}
 */
export function setContentType(nodeId, contentType) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const probe = applyContentType({ contentType: node.contentType }, contentType);
  if (!probe.changed) return probe.value;
  pushUndo();
  const result = applyContentType(node, contentType);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string} nodeId
 * @returns {string}
 */
export function getContentType(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  return readContentType(node);
}

/**
 * Set Markdown containerType (none | ul | ol).
 * @param {string} nodeId
 * @param {string} containerType
 * @returns {string|null}
 */
export function setContainerType(nodeId, containerType) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const probe = applyContainerType(
    { containerType: node.containerType },
    containerType
  );
  if (!probe.changed) return probe.value;
  pushUndo();
  const result = applyContainerType(node, containerType);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string} nodeId
 * @returns {string}
 */
export function getContainerType(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  return readContainerType(node);
}

/**
 * Per-container Plain heading emission (off by default).
 * @param {string} nodeId
 * @param {boolean} emitHeading
 * @returns {boolean|null}
 */
export function setPlainEmitHeading(nodeId, emitHeading) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const next = emitHeading === true;
  if (readPlainEmitHeading(node) === next) return next;
  pushUndo();
  const result = applyPlainEmitHeading(node, next);
  scheduleAutosave();
  return result.value;
}

/**
 * @param {string} nodeId
 * @returns {boolean}
 */
export function getPlainEmitHeading(nodeId) {
  const project = getProject();
  const node = project.nodes.find(n => n.id === nodeId);
  return readPlainEmitHeading(node);
}

/** Get assembled Document View text */
export function getCodeView() {
  return assemble(getProject());
}

/** Get reachable set */
export function getReachable() {
  return getReachableNodes(getProject());
}

/**
 * Set the side panel mode. Opening Document closes Package and vice versa.
 * @param {'hidden'|'document'|'package'} mode
 * @returns {'hidden'|'document'|'package'}
 */
export function setSidePanel(mode) {
  const project = getProject();
  const next = writeSidePanel(project, mode);
  scheduleAutosave();
  return next;
}

/** Toggle Document View: document ↔ hidden (Package → document). */
export function toggleCodeView() {
  const project = getProject();
  const next =
    getSidePanel(project) === SIDE_PANEL_DOCUMENT
      ? SIDE_PANEL_HIDDEN
      : SIDE_PANEL_DOCUMENT;
  writeSidePanel(project, next);
  scheduleAutosave();
  return next === SIDE_PANEL_DOCUMENT;
}

/** Toggle Package View: package ↔ hidden (Document → package). */
export function togglePackageView() {
  const project = getProject();
  const next =
    getSidePanel(project) === SIDE_PANEL_PACKAGE
      ? SIDE_PANEL_HIDDEN
      : SIDE_PANEL_PACKAGE;
  writeSidePanel(project, next);
  scheduleAutosave();
  return next === SIDE_PANEL_PACKAGE;
}

/** Set Document View open (true → document, false → hidden). */
export function setCodeViewOpen(open) {
  setSidePanel(open ? SIDE_PANEL_DOCUMENT : SIDE_PANEL_HIDDEN);
}

/**
 * Persist Show plans (`contextLayerVisible`). Hiding drops Plan selection/edit
 * so keyboard actions cannot hit an invisible node. Does not delete Plans.
 * @param {boolean} visible
 * @returns {boolean}
 */
export function setContextLayerVisible(visible) {
  const project = getProject();
  const next = visible === true;
  if (project.contextLayerVisible === next) return next;
  project.contextLayerVisible = next;
  if (!next) {
    filterSelection(id => {
      const node = project.nodes.find(n => n.id === id);
      return node && !isContextLayerNode(node);
    });
  }
  scheduleAutosave();
  return next;
}

/** Toggle Show plans. @returns {boolean} next visibility */
export function toggleContextLayerVisible() {
  return setContextLayerVisible(!getProject().contextLayerVisible);
}

/**
 * Write project transport kind / model / base URL (no API keys).
 * @param {unknown} patch
 */
export function setProjectTransport(patch) {
  const project = getProject();
  const next = writeProjectTransport(project, patch);
  scheduleAutosave();
  return next;
}

/**
 * Persist last package text for a node (Copy path). No undo.
 * @param {string|null|undefined} nodeId
 */
export function rememberLastPackage(nodeId) {
  const project = getProject();
  const ok = snapshotLastPackage(project, nodeId);
  if (ok) scheduleAutosave();
  return ok;
}

/**
 * Paste a reply onto a document node. Stores last package + last reply; does not apply.
 * @param {string|null|undefined} nodeId
 * @param {unknown} text
 */
export function pastePackageReply(nodeId, text) {
  const project = getProject();
  if (!nodeId || !project.nodes.some(n => n.id === nodeId)) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  pushUndo();
  const result = receivePackageReply(project, nodeId, text);
  if (result.ok) snapshotLastPackage(project, nodeId);
  scheduleAutosave();
  return result;
}

/**
 * Send the computed Package via the live transport. Stores last package + last reply.
 * @param {string|null|undefined} nodeId
 * @param {{ fetch?: Function, apiKey?: string, steeringNote?: string }} [deps]
 */
export async function sendSelectedPackage(nodeId, deps = {}) {
  const project = getProject();
  if (!nodeId || !project.nodes.some(n => n.id === nodeId)) {
    return { ok: false, reason: 'no-selection' };
  }
  pushUndo();
  const result = await sendNodePackage(project, nodeId, deps);
  scheduleAutosave();
  return result;
}

/**
 * Resend with the previous attempt plus a steering note. Does not close the tab.
 * @param {string|null|undefined} nodeId
 * @param {{ fetch?: Function, apiKey?: string, steeringNote?: string }} [deps]
 */
export async function resendSelectedPackage(nodeId, deps = {}) {
  const project = getProject();
  const node = nodeId ? project.nodes.find(n => n.id === nodeId) : null;
  if (!node) return { ok: false, reason: 'no-selection' };
  pushUndo();
  const result = await sendNodePackage(project, nodeId, { ...deps, resend: true });
  scheduleAutosave();
  return result;
}

/** Session-only: pending-review tabs hidden from the strip without discard. */
const dismissedReviewTabIds = new Set();

/**
 * Accept a pending reply onto the node. Undo restores pre-Accept title/content.
 * @param {string|null|undefined} nodeId
 * @param {{ title?: string, content?: string }} [draft]
 */
export function acceptPackageReply(nodeId, draft = {}) {
  const project = getProject();
  const node = nodeId ? project.nodes.find(n => n.id === nodeId) : null;
  if (!node) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  if (node.pendingReview !== true) {
    return { ok: false, reason: 'no-pending', applied: false };
  }
  pushUndo();
  const result = applyPackageReply(project, nodeId, draft);
  dismissedReviewTabIds.delete(nodeId);
  scheduleAutosave();
  return result;
}

/**
 * Reject a pending reply. Tab closes; title/content are not written.
 * @param {string|null|undefined} nodeId
 */
export function rejectSelectedReply(nodeId) {
  const project = getProject();
  const node = nodeId ? project.nodes.find(n => n.id === nodeId) : null;
  if (!node) {
    return { ok: false, reason: 'no-selection' };
  }
  if (node.pendingReview !== true) {
    return { ok: false, reason: 'no-pending' };
  }
  pushUndo();
  const result = rejectPackageReply(project, nodeId);
  dismissedReviewTabIds.delete(nodeId);
  scheduleAutosave();
  return result;
}

/**
 * Package View tab list for the current selection.
 * @param {string|null|undefined} [selectedId]
 */
export function getPackageTabs(selectedId) {
  const id = selectedId === undefined ? getSelected() : selectedId;
  return listPackageTabs(getProject(), id, dismissedReviewTabIds);
}

/**
 * Hide a pending-review tab without discarding the reply.
 * @param {string|null|undefined} nodeId
 */
export function dismissPackageTab(nodeId) {
  if (!nodeId) return false;
  dismissedReviewTabIds.add(nodeId);
  return true;
}
