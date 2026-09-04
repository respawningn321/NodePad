/**
 * Structural drop — classify and apply Structural actions after a drag-end
 * (and insert-hover eligibility).
 *
 * Priority (hard-coded): Unparent → Insert into connection → Nest → plain commit.
 * Pointer resolves hits (edgeId / nestTargetId) and chrome; this module owns policy.
 *
 * @see CONTEXT.md — Structural action, Structural drop, Nest, Unparent,
 *   Insert into connection
 */

import { isHeadNode, isFileContainer } from './node.js';
import {
  insertNodeOnEdge,
  connectChildToChainTail,
  isInsertablePathEdge
} from './edge.js';
import { isDocumentPathEdge } from './layers.js';
import {
  removeFromContainer,
  reparentOnto,
  attachChild,
  getDescendantIds,
  getNestError,
  sealFilePath,
  planEdgesWerePromoted
} from './hierarchy.js';
import {
  isOutsideParentBounds,
  shouldUnparentFromParent,
  ensureChildInWell,
  fitContainerAndAncestors
} from './containerGeometry.js';

/**
 * Whether a node has no in/out edges (free for Insert into connection).
 * @param {object} project
 * @param {string} nodeId
 */
export function isFreeForInsert(project, nodeId) {
  if (!nodeId || !project) return false;
  return !project.edges.some(
    e => isDocumentPathEdge(e) && (e.source === nodeId || e.target === nodeId)
  );
}

/**
 * After A→B is split to A→node→B, which container (if any) should receive the
 * inserted node? Only when the cut edge was inside a container family:
 * - siblings sharing parentId, or
 * - parent→child edge (source container lists target as child)
 * External free-peer chains (incl. container→container) → null.
 *
 * @param {object} project
 * @param {string} sourceId original edge source
 * @param {string} targetId original edge target
 * @returns {string|null} parent id to nest under
 */
export function nestParentAfterInsert(project, sourceId, targetId) {
  const src = project.nodes.find(n => n.id === sourceId);
  const tgt = project.nodes.find(n => n.id === targetId);
  if (!src || !tgt) return null;
  if (src.parentId && src.parentId === tgt.parentId) {
    return src.parentId;
  }
  if (
    src.isContainer &&
    Array.isArray(src.children) &&
    src.children.includes(tgt.id)
  ) {
    return src.id;
  }
  return null;
}

/**
 * Shared insert-hover / insert eligibility once pointer has a candidate edgeId.
 * @param {object} project
 * @param {string} nodeId dragged node
 * @param {string|null} edgeId pre-resolved near edge
 * @returns {string|null} edgeId to highlight / use, or null
 */
export function resolveInsertHover(project, nodeId, edgeId) {
  if (!project || !nodeId || !edgeId) return null;
  const node = project.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  if (isHeadNode(project, node)) return null;
  if (!isFreeForInsert(project, nodeId)) return null;

  const edge = project.edges.find(e => e.id === edgeId);
  if (!edge) return null;
  if (!isInsertablePathEdge(edge)) return null;
  if (edge.source === nodeId || edge.target === nodeId) return null;
  // A container sitting on its children's path must not Insert onto those
  // edges — that splices it onto Active path and steals the children's I/O.
  const inside = new Set(getDescendantIds(project, nodeId));
  if (inside.has(edge.source) || inside.has(edge.target)) return null;
  return edgeId;
}

/**
 * Would Shift-unparent succeed for these intentional nested roots?
 * Mirrors doUnparentIfOutsideInGesture grouping rules (no mutation).
 */
function wouldUnparent(project, nestedIds, dropPoint) {
  if (!nestedIds.length) return false;

  const byParent = new Map();
  for (const id of nestedIds) {
    const n = project.nodes.find(x => x.id === id);
    if (!n?.parentId) continue;
    const pid = n.parentId;
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(id);
  }

  for (const [parentId, group] of byParent) {
    const should =
      group.length === 1
        ? isOutsideParentBounds(project, group[0], 4, dropPoint)
        : shouldUnparentFromParent(project, parentId, group, 4, dropPoint);
    if (should) return true;
  }
  return false;
}

/**
 * Classify a structural drop into a plan.
 *
 * @param {object} project
 * @param {object} outcome
 * @param {string[]} outcome.intentionalIds selection roots at drop
 * @param {string|null} [outcome.dragAnchorId]
 * @param {{ x: number, y: number }|null} [outcome.dropPoint]
 * @param {boolean} [outcome.wantUnparent] Shift-unparent intent
 * @param {string|null} [outcome.edgeId] pre-resolved edge under drag (or null)
 * @param {string|null} [outcome.nestTargetId] pre-resolved nest target id
 * @param {boolean} [outcome.allowStructural] false when click-collapse / no anchor
 * @returns {{
 *   positionCommit: 'normal'|'skipFit',
 *   action: null|{ type: string, [key: string]: any },
 *   refitParentIds: string[]|null,
 *   feedback: null|{ code: string }
 * }}
 */
export function classifyStructuralDrop(project, outcome = {}) {
  const intentional = (outcome.intentionalIds || []).filter(Boolean);
  const dragAnchorId = outcome.dragAnchorId || null;
  const dropPoint = outcome.dropPoint || null;
  const wantUnparent = !!outcome.wantUnparent;
  const edgeId = outcome.edgeId || null;
  const nestTargetId = outcome.nestTargetId || null;
  const allowStructural = outcome.allowStructural !== false;

  const nestedIntentional = intentional.filter(id => {
    const n = project.nodes.find(x => x.id === id);
    return n && n.parentId;
  });
  const oldParentIds = [
    ...new Set(
      nestedIntentional
        .map(id => project.nodes.find(x => x.id === id)?.parentId)
        .filter(Boolean)
    )
  ];

  let positionCommit = 'normal';
  /** @type {string[]|null} */
  let refitParentIds = null;

  // ── 1. Unparent (wins entirely when it would succeed) ───────────
  if (wantUnparent && nestedIntentional.length > 0) {
    positionCommit = 'skipFit';
    if (wouldUnparent(project, nestedIntentional, dropPoint)) {
      return {
        positionCommit: 'skipFit',
        action: {
          type: 'unparent',
          childIds: nestedIntentional.slice(),
          dropPoint: dropPoint ? { x: dropPoint.x, y: dropPoint.y } : null
        },
        refitParentIds: null,
        feedback: null
      };
    }
    // Still inside — commit without fit, refit parents; may still insert/nest
    refitParentIds = oldParentIds;
  }

  if (!allowStructural) {
    return {
      positionCommit,
      action: null,
      refitParentIds,
      feedback: null
    };
  }

  const onlyOne =
    intentional.length === 1
      ? intentional[0]
      : intentional.length === 0 && dragAnchorId
        ? dragAnchorId
        : null;

  // ── 2. Insert into connection (single free intentional only) ────
  /** @type {{ code: string }|null} */
  let feedback = null;

  if (onlyOne && intentional.length <= 1) {
    const draggedId = onlyOne;
    const dragged = project.nodes.find(n => n.id === draggedId);

    if (edgeId && dragged) {
      const hoverOk = resolveInsertHover(project, draggedId, edgeId);
      if (hoverOk) {
        return {
          positionCommit,
          action: { type: 'insert', nodeId: draggedId, edgeId: hoverOk },
          refitParentIds,
          feedback: null
        };
      }
      // Near an edge but not eligible — feedback; nest may still win
      if (isHeadNode(project, dragged)) {
        feedback = { code: 'head_insert' };
      } else if (!isFreeForInsert(project, draggedId)) {
        feedback = { code: 'already_connected' };
      }
    }
  }

  // ── 3. Nest (single or multi intentional roots) ─────────────────
  if (nestTargetId) {
    const nestIds =
      intentional.length > 0
        ? intentional.slice()
        : dragAnchorId
          ? [dragAnchorId]
          : [];
    if (nestIds.length > 0) {
      const target = project.nodes.find(n => n.id === nestTargetId);
      const draggedFiles = nestIds.filter(id => {
        const n = project.nodes.find(x => x.id === id);
        return n && (isFileContainer(n) || isHeadNode(project, n));
      });
      if (draggedFiles.length > 0) {
        // File onto File — not a Nest
        if (target && (isFileContainer(target) || isHeadNode(project, target))) {
          // fall through to plain commit
        } else if (draggedFiles.length === 1 && target && !isHeadNode(project, target)) {
          // Drag a File onto a free regular node → Nest the node into the File
          return {
            positionCommit,
            action: {
              type: 'nest',
              childIds: [nestTargetId],
              parentId: draggedFiles[0]
            },
            refitParentIds,
            feedback
          };
        }
      } else {
        return {
          positionCommit,
          action: {
            type: 'nest',
            childIds: nestIds,
            parentId: nestTargetId
          },
          refitParentIds,
          feedback
        };
      }
    }
  }

  return {
    positionCommit,
    action: null,
    refitParentIds,
    feedback
  };
}

/**
 * Apply a classified plan's structural action (not position commit).
 * Mutates project. Does not push undo or autosave — caller owns gesture/undo.
 *
 * @param {object} project
 * @param {ReturnType<typeof classifyStructuralDrop>} plan
 * @param {{ gesture?: boolean }} [opts] reserved; apply never pushes undo
 * @returns {{
 *   ok: boolean,
 *   code: string,
 *   count?: number,
 *   parentIds?: string[],
 *   refitParentIds?: string[],
 *   reason?: string
 * }}
 */
export function applyStructuralDrop(project, plan, opts = {}) {
  void opts; // gesture flag documented for callers; undo is external

  if (!plan || !plan.action) {
    return {
      ok: false,
      code: 'none',
      refitParentIds: plan?.refitParentIds || []
    };
  }

  const { action } = plan;

  if (action.type === 'unparent') {
    return applyUnparent(project, action.childIds || [], action.dropPoint || null);
  }
  if (action.type === 'insert') {
    return applyInsert(project, action.nodeId, action.edgeId);
  }
  if (action.type === 'nest') {
    return applyNest(project, action.childIds || [], action.parentId);
  }

  return { ok: false, code: 'unknown', reason: 'Unknown structural action' };
}

function applyUnparent(project, childIds, dropPoint = null) {
  const ids = (childIds || []).filter(Boolean);
  const nested = [];
  for (const id of ids) {
    const n = project.nodes.find(x => x.id === id);
    if (n && n.parentId) nested.push(id);
  }
  if (nested.length === 0) {
    return { ok: false, code: 'unparent', reason: 'Not nested', count: 0, parentIds: [] };
  }

  // Group by parent — same as doUnparentIfOutsideInGesture
  const byParent = new Map();
  for (const id of nested) {
    const n = project.nodes.find(x => x.id === id);
    if (!n?.parentId) continue;
    const pid = n.parentId;
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(id);
  }

  const parentIds = [];
  let count = 0;
  for (const [parentId, group] of byParent) {
    const should =
      group.length === 1
        ? isOutsideParentBounds(project, group[0], 4, dropPoint)
        : shouldUnparentFromParent(project, parentId, group, 4, dropPoint);
    if (!should) continue;

    for (const id of group) {
      const prev = removeFromContainer(project, id);
      if (prev) {
        count += 1;
        if (!parentIds.includes(prev)) parentIds.push(prev);
      }
    }
  }

  if (count === 0) {
    return {
      ok: false,
      code: 'unparent',
      reason: 'Still inside container',
      count: 0,
      parentIds: [],
      refitParentIds: []
    };
  }

  return {
    ok: true,
    code: 'unparent',
    count,
    parentIds,
    refitParentIds: parentIds
  };
}

function applyInsert(project, nodeId, edgeId) {
  const result = insertNodeOnEdge(project, nodeId, edgeId);
  if (!result.ok) {
    return {
      ok: false,
      code: 'insert',
      reason: result.reason || 'Insert failed'
    };
  }

  const nestParent = nestParentAfterInsert(
    project,
    result.sourceId,
    result.targetId
  );
  if (nestParent) {
    reparentOnto(project, nodeId, nestParent);
  }

  return {
    ok: true,
    code: 'insert',
    count: 1,
    nestParentId: nestParent || null
  };
}

function applyNest(project, childIds, parentId) {
  const raw = (Array.isArray(childIds) ? childIds : childIds ? [childIds] : []).filter(
    Boolean
  );
  const seen = new Set();
  const list = [];
  for (const id of raw) {
    if (seen.has(id)) continue;
    seen.add(id);
    list.push(id);
  }

  if (!parentId || list.length === 0) {
    return { ok: false, code: 'nest', reason: 'Invalid drop target' };
  }
  const parent = project.nodes.find(n => n.id === parentId);
  if (!parent) return { ok: false, code: 'nest', reason: 'Node not found' };

  const toNest = list.filter(id => id !== parentId);
  if (toNest.length === 0) {
    return { ok: false, code: 'nest', reason: 'Invalid drop target' };
  }

  for (const childId of toNest) {
    const child = project.nodes.find(n => n.id === childId);
    if (!child) return { ok: false, code: 'nest', reason: 'Node not found' };
    const nestErr = getNestError(project, parentId, childId);
    if (nestErr) {
      return { ok: false, code: 'nest', reason: nestErr };
    }
  }

  // Single intentional — reparentOnto (fit + chain)
  if (toNest.length === 1) {
    const childId = toNest[0];
    const child = project.nodes.find(n => n.id === childId);
    if (child?.parentId === parentId) {
      connectChildToChainTail(project, parentId, childId);
      if (parent.isHead) sealFilePath(project, parentId);
      return { ok: true, code: 'nest', count: 1 };
    }
    const ok = reparentOnto(project, childId, parentId);
    if (!ok) return { ok: false, code: 'nest', reason: 'Could not reparent' };
    if (parent.isHead) sealFilePath(project, parentId);
    return {
      ok: true,
      code: 'nest',
      count: 1,
      promoted: planEdgesWerePromoted()
    };
  }

  let count = 0;
  let promoted = false;
  for (const childId of toNest) {
    const child = project.nodes.find(n => n.id === childId);
    if (!child) continue;
    if (child.parentId === parentId) {
      connectChildToChainTail(project, parentId, childId);
      count += 1;
      continue;
    }
    const ok = attachChild(project, parentId, childId, {
      rewireEdges: true,
      fit: false,
      connectChain: true
    });
    if (!ok) {
      return { ok: false, code: 'nest', reason: 'Could not reparent' };
    }
    if (planEdgesWerePromoted()) promoted = true;
    count += 1;
  }

  for (const childId of toNest) {
    ensureChildInWell(project, parentId, childId);
  }
  fitContainerAndAncestors(project, parentId);
  if (parent.isHead) sealFilePath(project, parentId);

  return { ok: true, code: 'nest', count, promoted };
}
