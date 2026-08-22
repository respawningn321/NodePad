/**
 * Plain-text package builder — 0.3 contract (Decisions §5).
 *
 * One document node. Goal / purpose = Head + Head-attached Plans.
 * Attached Plans = direct + Group covering on leaves. Linked Plans = one hop.
 * Plan container = one payload. Collapse → title only.
 */

import { assemble, getReachableNodes } from './assembler.js';
import { getNode, getChildIds } from './hierarchy.js';
import {
  isPlanContainer,
  isGroupContainer,
  enclosingFileId
} from './node.js';
import {
  isContextLayerNode,
  isDocumentLayerNode,
  isContextAttachEdge,
  isContextLinkEdge
} from './layers.js';
import { sanitizeFileBase } from './fileStore.js';
import {
  copyTextToClipboard,
  exportTextToDisk
} from './documentExport.js';

const INSTRUCTION = 'Work on the following unit.';
const EMPTY_ATTACHED = 'No plans attached';
const NO_HEAD_GOAL = 'No file (Head)';
export const EMPTY_PACKAGE_PREVIEW =
  'Select a document node to preview its Package.';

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
 * 0.3: the selected node only (Heads emit nothing). Descendants are post-0.3.
 * @param {object} project
 * @param {object} node
 * @returns {Set<string>}
 */
export function packageUnitIds(project, node) {
  void project;
  const ids = new Set();
  if (!node || !isDocumentLayerNode(node)) return ids;
  if (!node.isHead) ids.add(node.id);
  return ids;
}

function isLeafDocument(node) {
  return !!(
    node &&
    isDocumentLayerNode(node) &&
    !node.isHead &&
    !node.isContainer
  );
}

/**
 * Heads from which this node is reachable on the document path,
 * plus the enclosing File (sealed path; membership is hierarchy).
 * @param {object} project
 * @param {string} nodeId
 * @returns {object[]}
 */
function owningHeads(project, nodeId) {
  const byId = new Map();
  const heads = (project.nodes || []).filter(n => n.isHead);
  for (const head of heads) {
    const reachable = getReachableNodes({ ...project, activeHeadId: head.id });
    if (reachable.has(nodeId)) byId.set(head.id, head);
  }
  const fileId = enclosingFileId(project, nodeId);
  if (fileId) {
    const file = getNode(project, fileId);
    if (file) byId.set(file.id, file);
  }
  const owners = [...byId.values()];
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

function planTitle(plan) {
  return (plan.title || '').trim() || plan.id;
}

function sortPlans(plans) {
  plans.sort((a, b) => {
    const t = planTitle(a).localeCompare(planTitle(b));
    if (t !== 0) return t;
    return String(a.id).localeCompare(String(b.id));
  });
  return plans;
}

/**
 * One Plan payload. Plan container = title/body then children in well order.
 * Collapsed Plan or Plan container → title only.
 * @param {object} project
 * @param {object} plan
 * @returns {string}
 */
function formatPlanPayload(project, plan) {
  if (!plan) return '';
  const title = planTitle(plan);
  if (plan.collapsed) return title;
  const body = plan.content == null ? '' : String(plan.content);
  const parts = [title];
  if (body) parts.push(body);
  if (isPlanContainer(plan)) {
    for (const cid of getChildIds(project, plan.id)) {
      const child = getNode(project, cid);
      if (!child || !isContextLayerNode(child)) continue;
      const chunk = formatPlanPayload(project, child);
      if (chunk) {
        parts.push('');
        parts.push(chunk);
      }
    }
  }
  return parts.join('\n');
}

/**
 * Loose Plans attached to any of the given document ids.
 * Nested children are not in this graph (inner attach is post-0.3).
 * @param {object} project
 * @param {Set<string>} docIds
 * @returns {Map<string, object>}
 */
function plansAttachedTo(project, docIds) {
  const byPlan = new Map();
  if (!docIds || docIds.size === 0) return byPlan;
  for (const edge of project.edges || []) {
    if (!isContextAttachEdge(edge)) continue;
    if (!docIds.has(edge.target)) continue;
    const plan = getNode(project, edge.source);
    if (!plan || !isContextLayerNode(plan) || plan.parentId) continue;
    if (!byPlan.has(plan.id)) byPlan.set(plan.id, plan);
  }
  return byPlan;
}

/**
 * Ancestor Group containers of a leaf (covering Attach hosts).
 * File / Head is not covering. Inner Groups do not inherit as packages.
 * @param {object} project
 * @param {object} node
 * @returns {string[]}
 */
function ancestorGroupIds(project, node) {
  const ids = [];
  let cur = node;
  const guard = new Set();
  while (cur?.parentId && !guard.has(cur.id)) {
    guard.add(cur.id);
    const parent = getNode(project, cur.parentId);
    if (!parent) break;
    if (isGroupContainer(parent)) ids.push(parent.id);
    cur = parent;
  }
  return ids;
}

function formatHeadGoal(head) {
  if (!head) return NO_HEAD_GOAL;
  const title = (head.title || '').trim();
  const content = head.content == null ? '' : String(head.content).trim();
  if (title && content) return `${title}\n\n${content}`;
  if (title) return title;
  if (content) return content;
  return NO_HEAD_GOAL;
}

function formatGoal(head, project, goalPlans) {
  const headText = formatHeadGoal(head);
  if (!goalPlans.length) return headText;
  const payloads = goalPlans.map(p => formatPlanPayload(project, p)).filter(Boolean);
  if (!payloads.length) return headText;
  return [headText, ...payloads].join('\n\n');
}

function formatPlanSection(project, plans, emptyLine) {
  if (!plans.length) return emptyLine;
  return plans.map(p => formatPlanPayload(project, p)).join('\n\n');
}

function linkedPlansFrom(project, shippedIds) {
  const linked = [];
  const seen = new Set();
  for (const edge of project.edges || []) {
    if (!isContextLinkEdge(edge)) continue;
    const a = edge.source;
    const b = edge.target;
    let other = null;
    if (shippedIds.has(a) && !shippedIds.has(b)) other = b;
    else if (shippedIds.has(b) && !shippedIds.has(a)) other = a;
    if (!other || seen.has(other)) continue;
    const plan = getNode(project, other);
    if (!plan || !isContextLayerNode(plan) || plan.parentId) continue;
    seen.add(other);
    linked.push(plan);
  }
  return sortPlans(linked);
}

/**
 * Build a package for one document node.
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

  const goalPlanMap = head
    ? plansAttachedTo(project, new Set([head.id]))
    : new Map();
  const shipped = new Set(goalPlanMap.keys());
  const goalPlans = sortPlans([...goalPlanMap.values()]);

  const attachTargets = new Set();
  if (!node.isHead) attachTargets.add(node.id);
  if (isLeafDocument(node)) {
    for (const gid of ancestorGroupIds(project, node)) {
      attachTargets.add(gid);
    }
  }
  const attachedPlans = [];
  for (const [id, plan] of plansAttachedTo(project, attachTargets)) {
    if (shipped.has(id)) continue;
    shipped.add(id);
    attachedPlans.push(plan);
  }
  sortPlans(attachedPlans);

  const linkedPlans = linkedPlansFrom(project, shipped);

  const text = [
    INSTRUCTION,
    '',
    '## Goal / purpose',
    formatGoal(head, project, goalPlans),
    '',
    '## Document',
    body,
    '',
    '## Attached Plans',
    formatPlanSection(project, attachedPlans, EMPTY_ATTACHED),
    '',
    '## Linked Plans (secondary)',
    formatPlanSection(project, linkedPlans, ''),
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
 * Package View preview: the same string Copy/Download emit, or empty-state
 * copy when the selection is not a document node (no invented dump).
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   text: string,
 *   fileName?: string,
 *   ambiguousOwner?: boolean
 * }}
 */
export function previewPackage(project, nodeId) {
  const built = buildPackage(project, nodeId);
  if (!built.ok) {
    return {
      ok: false,
      reason: built.reason || 'no-selection',
      text: EMPTY_PACKAGE_PREVIEW
    };
  }
  return built;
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
