/**
 * Package mail session — Paste / Send / Accept / Reject / Resend and
 * pending-review tabs, framed with undo + autosave.
 *
 * Package text, body extract/apply, and the live transport adapter stay in
 * model modules. This module is session framing (selection, undo, autosave,
 * review-tab dismiss). `fetch` stays injected on Send / Resend.
 */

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
  popUndo,
  scheduleAutosave,
  setProjectReplaceHook
} from './store.js';

/** Session-only: pending-review tabs hidden from the strip without discard. */
const dismissedReviewTabIds = new Set();

function resetDismissedReviewTabs() {
  dismissedReviewTabIds.clear();
}

setProjectReplaceHook(resetDismissedReviewTabs);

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
 * @param {{ steeringNote?: unknown, resend?: boolean, task?: unknown }} [extras]
 */
export function rememberLastPackage(nodeId, extras = {}) {
  const project = getProject();
  const ok = snapshotLastPackage(project, nodeId, extras);
  if (ok) scheduleAutosave();
  return ok;
}

/**
 * Paste a reply onto a document node. Stores last package + last reply; does not apply.
 * Freezes the live Task (not Tweak) when the Job becomes pending.
 * @param {string|null|undefined} nodeId
 * @param {unknown} text
 * @param {{ task?: unknown, steeringNote?: unknown }} [extras]
 */
export function pastePackageReply(nodeId, text, extras = {}) {
  const project = getProject();
  if (!nodeId || !project.nodes.some(n => n.id === nodeId)) {
    return { ok: false, reason: 'no-selection', applied: false };
  }
  pushUndo();
  const liveTask =
    extras.task != null
      ? String(extras.task)
      : extras.steeringNote != null
        ? String(extras.steeringNote)
        : '';
  const result = receivePackageReply(project, nodeId, text);
  const node = project.nodes.find(n => n.id === nodeId);
  if (node && node.pendingReview === true) {
    snapshotLastPackage(project, nodeId, {
      task: liveTask,
      freezeTask: true
    });
  }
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

/**
 * Accept a pending reply onto the node. Undo restores pre-Accept content.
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
  if (!result.ok) {
    popUndo();
    return result;
  }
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
  if (!result.ok) {
    popUndo();
    return result;
  }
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
