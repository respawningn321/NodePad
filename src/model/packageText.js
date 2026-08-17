/**
 * Plain-text package builder — selection unit + attached Plans only.
 *
 * Copy/download adapter over this text. Never follows Plan↔Plan links.
 * Restricted assemble reuses the Document View translators for the unit.
 */

import { assemble, getReachableNodes } from './assembler.js';
import { getNode, getDescendantIds } from './hierarchy.js';
import {
  isContextLayerNode,
  isDocumentLayerNode,
  isContextAttachEdge
} from './layers.js';
import { sanitizeFileBase } from './fileStore.js';
import {
  copyTextToClipboard,
  exportTextToDisk
} from './documentExport.js';

const INSTRUCTION = 'Work on the following unit.';
const EMPTY_NOTES = 'No plan notes attached';
const NO_HEAD_GOAL = 'No file (Head)';

/**
 * Download name: package-<project>-<node>.txt
 * @param {object} project
 * @param {object|null|undefined} node
 * @returns {string}
 */
export function packageFileName(project, node) {
  const projectBase = sanitizeFileBase((project?.name || '').trim() || 'untitled');
  const title = (node?.title || '').trim();
  const nodeBase = title
    ? sanitizeFileBase(title)
    : sanitizeFileBase(node?.id || 'node');
  return `package-${projectBase}-${nodeBase}.txt`;
}

/**
 * Document-layer ids that form the packaged unit.
 * Single node: itself. Container / Head: itself (if it emits) + descendants.
 * @param {object} project
 * @param {object} node
 * @returns {Set<string>}
 */
export function packageUnitIds(project, node) {
  const ids = new Set();
  if (!node || !isDocumentLayerNode(node)) return ids;
  if (!node.isHead) ids.add(node.id);
  if (node.isContainer || node.isHead) {
    for (const id of getDescendantIds(project, node.id)) {
      const child = getNode(project, id);
      if (child && isDocumentLayerNode(child) && !child.isHead) ids.add(id);
    }
  }
  return ids;
}

/**
 * Heads from which this node is reachable on the document path.
 * @param {object} project
 * @param {string} nodeId
 * @returns {object[]}
 */
function owningHeads(project, nodeId) {
  const heads = (project.nodes || []).filter(n => n.isHead);
  const owners = [];
  for (const head of heads) {
    const reachable = getReachableNodes({ ...project, activeHeadId: head.id });
    if (reachable.has(nodeId)) owners.push(head);
  }
  owners.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return owners;
}

/**
 * @param {object} project
 * @param {string} nodeId
 * @returns {{ head: object|null, ambiguous: boolean }}
 */
function resolveOwningHead(project, nodeId) {
  const node = getNode(project, nodeId);
  if (node?.isHead) return { head: node, ambiguous: false };
  const owners = owningHeads(project, nodeId);
  if (owners.length === 0) return { head: null, ambiguous: false };
  if (owners.length === 1) return { head: owners[0], ambiguous: false };
  // Decisions §5.4: when more than one Head can reach the unit, use the
  // Active Head and toast. Only mark ambiguous when that tie-break applies —
  // a non-owning Active Head must not be claimed as the goal.
  const active = owners.find(h => h.id === project.activeHeadId);
  if (active) return { head: active, ambiguous: true };
  return { head: owners[0], ambiguous: false };
}

function attachedPlansForUnit(project, unitIds) {
  const byPlan = new Map();
  for (const edge of project.edges || []) {
    if (!isContextAttachEdge(edge)) continue;
    if (!unitIds.has(edge.target)) continue;
    const plan = getNode(project, edge.source);
    const doc = getNode(project, edge.target);
    if (!plan || !isContextLayerNode(plan) || !doc) continue;
    let entry = byPlan.get(plan.id);
    if (!entry) {
      entry = { plan, docs: [] };
      byPlan.set(plan.id, entry);
    }
    if (!entry.docs.some(d => d.id === doc.id)) entry.docs.push(doc);
  }
  const list = [...byPlan.values()];
  list.sort((a, b) => {
    const ta = (a.plan.title || '').localeCompare(b.plan.title || '');
    if (ta !== 0) return ta;
    return String(a.plan.id).localeCompare(String(b.plan.id));
  });
  return list;
}

function formatNotes(entries) {
  if (entries.length === 0) return EMPTY_NOTES;
  return entries
    .map(({ plan, docs }) => {
      const titles = docs.map(d => (d.title || '').trim() || d.id).join(', ');
      const title = (plan.title || '').trim() || plan.id;
      const body = plan.content == null ? '' : String(plan.content);
      const lines = [`### ${title}`, `Attached to: ${titles}`];
      if (body) lines.push(body);
      return lines.join('\n');
    })
    .join('\n\n');
}

function formatGoal(head) {
  if (!head) return NO_HEAD_GOAL;
  const title = (head.title || '').trim();
  const content = head.content == null ? '' : String(head.content).trim();
  if (title && content) return `${title}\n\n${content}`;
  if (title) return title;
  if (content) return content;
  return NO_HEAD_GOAL;
}

/**
 * Build a package for one document node or container.
 *
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   text?: string,
 *   fileName?: string,
 *   ambiguousOwner?: boolean
 * }}
 */
export function buildPackage(project, nodeId) {
  if (!project || !nodeId) {
    return { ok: false, reason: 'no-selection' };
  }
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) {
    return { ok: false, reason: 'no-selection' };
  }

  const unit = packageUnitIds(project, node);
  const { head, ambiguous } = resolveOwningHead(project, node.id);
  const body = unit.size === 0 ? '' : assemble(project, {
    reachable: unit,
    headId: head?.id
  });
  // Notes include attaches to the selected node itself (Heads emit no body
  // but can still carry Plans). Do not add the Head to `unit` or assemble
  // would walk its path chain (whole-file dump is out of scope).
  const noteTargets = new Set(unit);
  noteTargets.add(node.id);
  const notes = formatNotes(attachedPlansForUnit(project, noteTargets));
  const text = [
    INSTRUCTION,
    '',
    '## Goal / purpose',
    formatGoal(head),
    '',
    '## Document',
    body,
    '',
    '## Notes / context',
    notes,
    ''
  ].join('\n');

  return {
    ok: true,
    text,
    fileName: packageFileName(project, node),
    ambiguousOwner: ambiguous
  };
}

/**
 * Copy package text for a selection node.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 */
export async function copyPackage(project, nodeId) {
  const built = buildPackage(project, nodeId);
  if (!built.ok) return { ok: false, reason: built.reason || 'no-selection' };
  const copied = await copyTextToClipboard(built.text);
  if (!copied.ok) {
    return { ok: false, reason: copied.reason || 'copy-failed', fileName: built.fileName };
  }
  return {
    ok: true,
    action: 'copy',
    text: built.text,
    fileName: built.fileName,
    ambiguousOwner: built.ambiguousOwner
  };
}

/**
 * Download package text for a selection node.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 */
export async function downloadPackage(project, nodeId) {
  const built = buildPackage(project, nodeId);
  if (!built.ok) return { ok: false, reason: built.reason || 'no-selection' };
  const saved = await exportTextToDisk({
    text: built.text,
    fileName: built.fileName,
    mimeType: 'text/plain'
  });
  return {
    ok: true,
    action: 'download',
    fileName: saved.fileName || built.fileName,
    text: built.text,
    ambiguousOwner: built.ambiguousOwner
  };
}
