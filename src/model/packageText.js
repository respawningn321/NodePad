/**
 * Plain-text package builder — 0.3 outbound contract.
 *
 * One document node. Skill + document-type module + Context + Section + Task.
 * Head title/content stay out. Head-attached Plans flatten into Context.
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
import {
  normalizeDocumentType,
  readCodeLanguage,
  codeLanguageLabel
} from './documentStructure.js';

export const EMPTY_PACKAGE_PREVIEW =
  'Select a document node to preview its Package.';

export const PREVIOUS_OUTPUT_HEADING = '## Previous output';
export const TWEAK_HEADING = '## Tweak';
export const CLOSING_LINE = 'Reply with the new section body only.';

const RESPONSE_SKILL = `ROLE: Section rewriter.
RULES:
1. Output ONLY the replacement section body (not the title unless the task explicitly says to change the title).
2. No preamble, no closing remarks, no markdown code fences around the whole answer unless the content itself requires them.
3. Obey Context constraints. Do not invent facts.
4. Do not mention jobs, node ids, JSON reply schemas, or tooling.`;

const TYPE_MODULES = {
  plain: {
    block:
      'Plain text. Paragraphs separated by blank lines. No markdown headings required.',
    rule5: '5. The body must be valid plain text content.'
  },
  markdown: {
    block:
      'Markdown. Preserve heading levels the section already uses. Do not wrap the entire answer in a single fence.',
    rule5: '5. The body must be valid markdown content.'
  },
  json: {
    block:
      'JSON object/array only. No trailing commentary. Pretty-print with 2-space indent.',
    rule5:
      '5. Output the JSON document itself — not wrapped in another object such as {"content":"..."} .'
  },
  yaml: {
    block:
      'YAML only. No --- document markers unless already present. 2-space indent.',
    rule5: '5. Output raw YAML only — not wrapped in JSON.'
  }
};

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
  // When more than one Head can reach the unit, use the Active Head for
  // document type. Only mark ambiguous when that tie-break applies.
  const active = owners.find(h => h.id === project.activeHeadId);
  if (active) return { head: active, ambiguous: true };
  return { head: owners[0], ambiguous: false };
}

/**
 * Owning Head for Package document type (orphan → none).
 * @param {object} project
 * @param {string|null|undefined} nodeId
 */
export function packageOwningHead(project, nodeId) {
  if (!project || !nodeId) return { head: null, ambiguous: false };
  const node = getNode(project, nodeId);
  if (!node) return { head: null, ambiguous: false };
  return resolveOwningHead(project, nodeId);
}

/**
 * Document type for extract / the type module. Orphan → plain.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 */
export function packageDocumentType(project, nodeId) {
  const { head } = packageOwningHead(project, nodeId);
  return normalizeDocumentType(head?.documentType);
}

function planTitle(plan) {
  // Never fall back to node id — outbound must not include ids.
  return (plan.title || '').trim() || 'untitled';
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
 * Nested Plan-container children as body text (not independent list items).
 * @param {object} project
 * @param {object} plan
 * @returns {string}
 */
function formatPlanInner(project, plan) {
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
      const chunk = formatPlanInner(project, child);
      if (chunk) {
        parts.push('');
        parts.push(chunk);
      }
    }
  }
  return parts.join('\n');
}

/**
 * One Context list item: `- <title>: <body>`. Collapse → title only.
 * @param {object} project
 * @param {object} plan
 * @returns {string}
 */
function formatPlanItem(project, plan) {
  const title = planTitle(plan);
  if (plan.collapsed) return `- ${title}`;
  const body = plan.content == null ? '' : String(plan.content);
  const parts = [];
  if (body) parts.push(body);
  if (isPlanContainer(plan)) {
    for (const cid of getChildIds(project, plan.id)) {
      const child = getNode(project, cid);
      if (!child || !isContextLayerNode(child)) continue;
      const chunk = formatPlanInner(project, child);
      if (chunk) parts.push(chunk);
    }
  }
  const payload = parts.join('\n\n');
  if (!payload) return `- ${title}`;
  return `- ${title}: ${payload}`;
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

function formatPlanList(project, plans) {
  if (!plans.length) return 'None.';
  return plans.map(p => formatPlanItem(project, p)).join('\n');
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

/** Whole-reply (or whole-answer fence) envelope unwrap only — never a `{`…`}` slice. */
function bodyFromPreviousOutput(text) {
  const raw = text == null ? '' : String(text);
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  const candidates = [trimmed];
  const fence = trimmed.match(
    /^```(?:[a-zA-Z0-9_+-]*)\s*\r?\n([\s\S]*?)\r?\n```\s*$/
  );
  if (fence) candidates.push(fence[1].trim());
  for (const candidate of candidates) {
    try {
      const data = JSON.parse(candidate);
      if (
        data &&
        typeof data === 'object' &&
        !Array.isArray(data) &&
        typeof data.content === 'string' &&
        Object.keys(data).every(
          k =>
            k === 'content' ||
            k === 'nodeId' ||
            k === 'title' ||
            k === 'notes' ||
            k === 'version'
        )
      ) {
        return data.content;
      }
    } catch {
      /* try next candidate */
    }
  }
  return raw;
}

function documentTypeModule(head) {
  const kind = normalizeDocumentType(head?.documentType);
  if (kind === 'code') {
    const label = codeLanguageLabel(readCodeLanguage(head));
    return {
      block: `${label} module/source code only. No markdown fences. No prose.`,
      rule5: '5. Output source only — no prose, no fences.'
    };
  }
  return TYPE_MODULES[kind] || TYPE_MODULES.plain;
}

function collectAttachedPlans(project, node, head) {
  const shipped = new Set();
  const attachedPlans = [];

  const addFrom = docIds => {
    for (const [id, plan] of plansAttachedTo(project, docIds)) {
      if (shipped.has(id)) continue;
      shipped.add(id);
      attachedPlans.push(plan);
    }
  };

  // Head-attached Plans are Plans, not Head settings — they ship in Attached.
  if (head) addFrom(new Set([head.id]));

  const attachTargets = new Set();
  if (!node.isHead) attachTargets.add(node.id);
  if (isLeafDocument(node)) {
    for (const gid of ancestorGroupIds(project, node)) {
      attachTargets.add(gid);
    }
  }
  addFrom(attachTargets);
  sortPlans(attachedPlans);
  return { attachedPlans, shipped };
}

/**
 * Task / previous output / tweak for this attempt.
 * Pending review freezes Task; otherwise the live steering note is Task.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ steeringNote?: unknown, resend?: boolean, task?: unknown, previousOutput?: unknown, tweak?: unknown }} [extras]
 */
export function resolvePackageAttempt(project, nodeId, extras = {}) {
  const node = nodeId ? getNode(project, nodeId) : null;
  const steering =
    extras.steeringNote != null ? String(extras.steeringNote) : '';
  const storedTask =
    node && typeof node.lastPackageTask === 'string' ? node.lastPackageTask : null;
  const lastReply =
    node && typeof node.lastReply === 'string' ? node.lastReply : '';
  const asResend =
    extras.resend === true || !!(node && node.pendingReview === true);

  if (extras.task != null && extras.previousOutput == null && extras.tweak == null && !asResend) {
    return { task: String(extras.task) };
  }

  if (asResend) {
    const task =
      extras.task != null
        ? String(extras.task)
        : storedTask != null
          ? storedTask
          : '';
    const previousOutput =
      extras.previousOutput != null ? String(extras.previousOutput) : lastReply;
    const tweak = extras.tweak != null ? String(extras.tweak) : steering;
    return { task, previousOutput, tweak };
  }

  // Until a Job is awaiting review, live Task wins so Copy/Send match this attempt.
  const task = extras.task != null ? String(extras.task) : steering;
  return { task };
}

/**
 * Task vs Tweak field for Package View. Task is always available for Copy;
 * Tweak is only for a live Resend. Frozen Task is read-only until Accept/Reject.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ liveConfigured?: boolean, task?: unknown, tweak?: unknown }} [extras]
 */
export function packageSteeringState(project, nodeId, extras = {}) {
  const node = nodeId ? getNode(project, nodeId) : null;
  if (!node || !isDocumentLayerNode(node)) {
    return {
      visible: false,
      role: 'task',
      value: '',
      readOnly: false,
      placeholder: 'Task for this send'
    };
  }
  const pending = node.pendingReview === true;
  const live = extras.liveConfigured === true;
  if (pending) {
    return {
      visible: live,
      role: 'tweak',
      value: extras.tweak != null ? String(extras.tweak) : '',
      readOnly: false,
      placeholder: 'Tweak for this attempt'
    };
  }
  return {
    visible: true,
    role: 'task',
    value: extras.task != null ? String(extras.task) : '',
    readOnly: false,
    placeholder: 'Task for this send'
  };
}

/**
 * Persist last package text. Freeze original Task only when a Job is awaiting
 * review (or freezeTask is set). Copy does not freeze.
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {string} text
 * @param {unknown} [task]
 * @param {{ freezeTask?: boolean }} [opts]
 */
export function rememberPackageSnapshot(project, nodeId, text, task, opts = {}) {
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) return false;
  node.lastPackage = String(text ?? '');
  const taskText = String(task ?? '');
  const freeze =
    opts.freezeTask === true ||
    (opts.freezeTask !== false && node.pendingReview === true && taskText !== '');
  if (freeze && typeof node.lastPackageTask !== 'string') {
    node.lastPackageTask = taskText;
  }
  return true;
}

/**
 * Build a package for one document node.
 *
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ task?: unknown, previousOutput?: unknown, tweak?: unknown }} [options]
 * @returns {{
 *   ok: boolean,
 *   reason?: string,
 *   text?: string,
 *   fileName?: string,
 *   ambiguousOwner?: boolean
 * }}
 */
export function buildPackage(project, nodeId, options = {}) {
  if (!project || !nodeId) {
    return { ok: false, reason: 'no-selection' };
  }
  const node = getNode(project, nodeId);
  if (!node || !isDocumentLayerNode(node)) {
    return { ok: false, reason: 'no-selection' };
  }

  const unit = packageUnitIds(project, node);
  const { head, ambiguous } = resolveOwningHead(project, node.id);
  const body =
    unit.size === 0
      ? ''
      : assemble(project, {
          reachable: unit,
          headId: head?.id
        });

  const { attachedPlans, shipped } = collectAttachedPlans(project, node, head);
  const linkedPlans = linkedPlansFrom(project, shipped);
  const typeMod = documentTypeModule(head);
  const title = (node.title || '').trim();
  const task = options.task != null ? String(options.task) : '';

  const parts = [
    `${RESPONSE_SKILL}\n${typeMod.rule5}`,
    '',
    '## Document type',
    typeMod.block,
    '',
    '## Context',
    'Attached plans:',
    formatPlanList(project, attachedPlans),
    '',
    'Linked plans:',
    formatPlanList(project, linkedPlans),
    '',
    '## Section',
    `Title: ${title}`,
    'Body:',
    body,
    '',
    '## Task',
    task,
    '',
    '## Closing',
    CLOSING_LINE
  ];

  if (options.previousOutput != null || options.tweak != null) {
    parts.push(
      '',
      PREVIOUS_OUTPUT_HEADING,
      options.previousOutput != null
        ? bodyFromPreviousOutput(options.previousOutput)
        : '',
      '',
      TWEAK_HEADING,
      options.tweak != null ? String(options.tweak) : ''
    );
  }

  return {
    ok: true,
    text: parts.join('\n'),
    fileName: packageFileName(project, node),
    ambiguousOwner: ambiguous
  };
}

/**
 * Package View preview: the same string Copy/Download/Send emit, or empty-state
 * copy when the selection is not a document node (no invented dump).
 * @param {object} project
 * @param {string|null|undefined} nodeId
 * @param {{ steeringNote?: unknown, resend?: boolean, task?: unknown }} [extras]
 */
export function previewPackage(project, nodeId, extras = {}) {
  const built = buildPackage(project, nodeId, resolvePackageAttempt(project, nodeId, extras));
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
 * @param {{ steeringNote?: unknown, resend?: boolean, task?: unknown }} [extras]
 */
export async function copyPackage(project, nodeId, extras = {}) {
  const opts = resolvePackageAttempt(project, nodeId, extras);
  const built = buildPackage(project, nodeId, opts);
  if (!built.ok) return { ok: false, reason: built.reason || 'no-selection' };
  const copied = await copyTextToClipboard(built.text);
  if (!copied.ok) {
    return { ok: false, reason: copied.reason || 'copy-failed', fileName: built.fileName };
  }
  rememberPackageSnapshot(project, nodeId, built.text, opts.task, {
    freezeTask: false
  });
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
 * @param {{ steeringNote?: unknown, resend?: boolean, task?: unknown }} [extras]
 */
export async function downloadPackage(project, nodeId, extras = {}) {
  const opts = resolvePackageAttempt(project, nodeId, extras);
  const built = buildPackage(project, nodeId, opts);
  if (!built.ok) return { ok: false, reason: built.reason || 'no-selection' };
  const saved = await exportTextToDisk({
    text: built.text,
    fileName: built.fileName,
    mimeType: 'text/plain'
  });
  rememberPackageSnapshot(project, nodeId, built.text, opts.task, {
    freezeTask: false
  });
  return {
    ok: true,
    action: 'download',
    fileName: saved.fileName || built.fileName,
    text: built.text,
    ambiguousOwner: built.ambiguousOwner
  };
}
