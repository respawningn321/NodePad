/**
 * Verification for ticket 4.7 — multi-select Shift-drag unparent from containers.
 * Run: node scripts/verify-assembly-4.7.mjs
 *
 * Seams: hierarchy outside-bounds / group decision, removeFromContainer edge
 * bridge, state doUnparentIfOutsideInGesture batch API.
 */
import {
  isOutsideParentBounds,
  shouldUnparentFromParent,
  removeFromContainer,
  CONTAINER_MIN_W,
  CONTAINER_MIN_H,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H
} from '../src/model/hierarchy.js';
import {
  setState,
  getState,
  doUnparentIfOutsideInGesture,
  doRemoveFromContainer,
  beginGesture,
  undo
} from '../src/state.js';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

function eq(a, b, msg) {
  if (a !== b) {
    failed += 1;
    console.error('FAIL:', msg);
    console.error('  expected:', JSON.stringify(b));
    console.error('  actual:  ', JSON.stringify(a));
  } else {
    console.log('ok:', msg);
  }
}

function node(id, opts = {}) {
  return {
    id,
    title: opts.title ?? id,
    content: opts.content ?? '',
    position: opts.position || { x: 0, y: 0 },
    width: opts.width ?? DEFAULT_NODE_W,
    height: opts.height ?? DEFAULT_NODE_H,
    collapsed: false,
    isHead: !!opts.isHead,
    documentType: 'plain',
    isContainer: !!opts.isContainer,
    parentId: opts.parentId ?? null,
    children: opts.children || [],
    applyIndentation: true,
    settings: {}
  };
}

/**
 * Container at (0,0) size 400×400 with three chained children A→B→C inside.
 * Optional free node F outside.
 */
function chainInContainer() {
  const parent = node('P', {
    isContainer: true,
    children: ['A', 'B', 'C'],
    position: { x: 0, y: 0 },
    width: 400,
    height: 400
  });
  const A = node('A', {
    parentId: 'P',
    position: { x: 40, y: 120 }
  });
  const B = node('B', {
    parentId: 'P',
    position: { x: 40, y: 200 }
  });
  const C = node('C', {
    parentId: 'P',
    position: { x: 40, y: 280 }
  });
  const F = node('F', {
    position: { x: 600, y: 100 }
  });
  return {
    version: 2,
    name: '4.7',
    activeHeadId: null,
    openTabIds: [],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    nodes: [parent, A, B, C, F],
    edges: [
      { id: 'eAB', source: 'A', target: 'B' },
      { id: 'eBC', source: 'B', target: 'C' }
    ],
    viewport: { x: 0, y: 0, zoom: 1 }
  };
}

function load(proj) {
  setState(JSON.parse(JSON.stringify(proj)));
}

// ─── hierarchy: single-node outside (regression) ───────────────────────────

{
  load(chainInContainer());
  const p = getState();
  // Center of A is inside P
  assert(
    !isOutsideParentBounds(p, 'A', 4, null),
    'child center inside parent → not outside'
  );
  // Drop pointer far outside
  assert(
    isOutsideParentBounds(p, 'A', 4, { x: 900, y: 900 }),
    'drop pointer outside parent → outside'
  );
  // Move A so its center is outside
  p.nodes.find(n => n.id === 'A').position = { x: 500, y: 120 };
  assert(
    isOutsideParentBounds(p, 'A', 4, null),
    'child center outside parent → outside'
  );
}

// ─── hierarchy: group decision (partial overlap unparents all) ─────────────

{
  load(chainInContainer());
  const p = getState();
  // B moved outside, A still inside — group must still unparent
  p.nodes.find(n => n.id === 'B').position = { x: 500, y: 200 };
  assert(
    shouldUnparentFromParent(p, 'P', ['A', 'B'], 4, null),
    'any selected child outside → unparent whole group'
  );
  // Both still inside, no drop → do not unparent
  load(chainInContainer());
  const p2 = getState();
  assert(
    !shouldUnparentFromParent(p2, 'P', ['A', 'B'], 4, null),
    'all children inside, no drop → stay nested'
  );
  // Drop outside → unparent even if centers inside
  assert(
    shouldUnparentFromParent(p2, 'P', ['A', 'B'], 4, { x: 800, y: 50 }),
    'drop pointer outside → unparent group'
  );
}

// ─── removeFromContainer: mid-chain bridge (single, regression) ────────────

{
  load(chainInContainer());
  const p = getState();
  removeFromContainer(p, 'B');
  const B = p.nodes.find(n => n.id === 'B');
  eq(B.parentId, null, 'B unparented');
  assert(!p.nodes.find(n => n.id === 'P').children.includes('B'), 'B left P.children');
  assert(
    p.edges.some(e => e.source === 'A' && e.target === 'C'),
    'A→C bridge after mid-chain unparent of B'
  );
  assert(
    !p.edges.some(e => e.source === 'B' || e.target === 'B'),
    'B has no edges to former family'
  );
}

// ─── state: multi-select unparent batch ────────────────────────────────────

{
  load(chainInContainer());
  // Drag A+B outside (centers) with free F also listed (must not break F)
  const p = getState();
  p.nodes.find(n => n.id === 'A').position = { x: 500, y: 120 };
  p.nodes.find(n => n.id === 'B').position = { x: 500, y: 200 };
  const result = doUnparentIfOutsideInGesture(['A', 'B', 'F'], null);
  assert(result.ok, 'batch unparent ok when outside');
  eq(result.count, 2, 'only nested selected nodes unparent (not free F)');
  assert(result.parentIds.includes('P'), 'reports old parent');

  const st = getState();
  eq(st.nodes.find(n => n.id === 'A').parentId, null, 'A free');
  eq(st.nodes.find(n => n.id === 'B').parentId, null, 'B free');
  eq(st.nodes.find(n => n.id === 'C').parentId, 'P', 'C still nested');
  eq(st.nodes.find(n => n.id === 'F').parentId, null, 'F still free');
  assert(
    !st.nodes.find(n => n.id === 'P').children.includes('A'),
    'A removed from children'
  );
  assert(
    !st.nodes.find(n => n.id === 'P').children.includes('B'),
    'B removed from children'
  );
  // Remaining chain: C alone; A and B disconnected from family
  assert(
    !st.edges.some(
      e =>
        (e.source === 'A' || e.target === 'A' || e.source === 'B' || e.target === 'B') &&
        (['P', 'C'].includes(e.source) || ['P', 'C'].includes(e.target))
    ),
    'A/B have no edges to former container family'
  );
}

// ─── state: still inside → no unparent ─────────────────────────────────────

{
  load(chainInContainer());
  const result = doUnparentIfOutsideInGesture(['A', 'B'], null);
  assert(!result.ok, 'inside bounds → not ok');
  eq(getState().nodes.find(n => n.id === 'A').parentId, 'P', 'A still nested when inside');
  eq(getState().nodes.find(n => n.id === 'B').parentId, 'P', 'B still nested when inside');
}

// ─── state: multi mid-chain leaves bridge for remainder ────────────────────

{
  load(chainInContainer());
  // Unparent only B (mid) via batch API with drop outside
  const result = doUnparentIfOutsideInGesture(['B'], { x: 900, y: 900 });
  assert(result.ok, 'single via batch API works');
  const st = getState();
  assert(
    st.edges.some(e => e.source === 'A' && e.target === 'C'),
    'bridge A→C when multi-API unparents mid B'
  );
}

// ─── sequential multi mid-chain: A→B→C unparent B+C leaves A free-out ──────

{
  load(chainInContainer());
  getState().nodes.find(n => n.id === 'B').position = { x: 500, y: 200 };
  getState().nodes.find(n => n.id === 'C').position = { x: 500, y: 280 };
  const result = doUnparentIfOutsideInGesture(['B', 'C'], null);
  assert(result.ok, 'unparent B+C together');
  eq(result.count, 2, 'two nodes left');
  const st = getState();
  eq(st.nodes.find(n => n.id === 'A').parentId, 'P', 'A remains in container');
  eq(st.nodes.find(n => n.id === 'B').parentId, null, 'B free');
  eq(st.nodes.find(n => n.id === 'C').parentId, null, 'C free');
  // A should not still point into B or C
  assert(
    !st.edges.some(e => e.source === 'A' && (e.target === 'B' || e.target === 'C')),
    'A no longer edges to unparented B/C'
  );
}

// ─── right-click Remove from container multi-select parity ─────────────────

{
  load(chainInContainer());
  const n = doRemoveFromContainer(['A', 'B']);
  eq(n, 2, 'Remove from container multi returns 2');
  eq(getState().nodes.find(n => n.id === 'A').parentId, null, 'A removed via menu API');
  eq(getState().nodes.find(n => n.id === 'B').parentId, null, 'B removed via menu API');
  eq(getState().nodes.find(n => n.id === 'C').parentId, 'P', 'C untouched by multi remove');
}

// ─── undo restores hierarchy + edges after batch unparent ──────────────────

{
  load(chainInContainer());
  beginGesture();
  getState().nodes.find(n => n.id === 'A').position = { x: 500, y: 120 };
  getState().nodes.find(n => n.id === 'B').position = { x: 500, y: 200 };
  doUnparentIfOutsideInGesture(['A', 'B'], null);
  assert(getState().nodes.find(n => n.id === 'A').parentId === null, 'pre-undo A free');
  undo();
  const st = getState();
  eq(st.nodes.find(n => n.id === 'A').parentId, 'P', 'undo restores A parent');
  eq(st.nodes.find(n => n.id === 'B').parentId, 'P', 'undo restores B parent');
  assert(
    st.edges.some(e => e.source === 'A' && e.target === 'B'),
    'undo restores A→B edge'
  );
  assert(
    st.edges.some(e => e.source === 'B' && e.target === 'C'),
    'undo restores B→C edge'
  );
}

// ─── different parents: only outside groups unparent ───────────────────────

{
  const p1 = node('P1', {
    isContainer: true,
    children: ['X'],
    position: { x: 0, y: 0 },
    width: 300,
    height: 300
  });
  const p2 = node('P2', {
    isContainer: true,
    children: ['Y'],
    position: { x: 400, y: 0 },
    width: 300,
    height: 300
  });
  const X = node('X', { parentId: 'P1', position: { x: 20, y: 100 } });
  const Y = node('Y', { parentId: 'P2', position: { x: 420, y: 100 } });
  load({
    version: 2,
    name: '4.7-multi-parent',
    activeHeadId: null,
    openTabIds: [],
    nodes: [p1, p2, X, Y],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 }
  });
  // Move only X outside its parent; Y stays inside P2
  getState().nodes.find(n => n.id === 'X').position = { x: 800, y: 100 };
  const result = doUnparentIfOutsideInGesture(['X', 'Y'], null);
  assert(result.ok, 'multi-parent partial unparent ok');
  eq(result.count, 1, 'only X unparented');
  eq(getState().nodes.find(n => n.id === 'X').parentId, null, 'X free');
  eq(getState().nodes.find(n => n.id === 'Y').parentId, 'P2', 'Y still in P2');
}

// ─── does not unparent expanded descendants not in intentional list ────────

{
  // Container M nested in P; child G under M. Select only M (not G).
  const P = node('P', {
    isContainer: true,
    children: ['M'],
    position: { x: 0, y: 0 },
    width: 500,
    height: 500
  });
  const M = node('M', {
    isContainer: true,
    parentId: 'P',
    children: ['G'],
    position: { x: 40, y: 120 },
    width: 280,
    height: 220
  });
  const G = node('G', {
    parentId: 'M',
    position: { x: 60, y: 200 }
  });
  load({
    version: 2,
    name: '4.7-desc',
    activeHeadId: null,
    openTabIds: [],
    nodes: [P, M, G],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 }
  });
  // Move M (and would-be drag expands G) outside P — only list M intentionally
  getState().nodes.find(n => n.id === 'M').position = { x: 600, y: 120 };
  getState().nodes.find(n => n.id === 'G').position = { x: 620, y: 200 };
  const result = doUnparentIfOutsideInGesture(['M'], null);
  assert(result.ok, 'nested container unparents');
  eq(getState().nodes.find(n => n.id === 'M').parentId, null, 'M free of P');
  eq(getState().nodes.find(n => n.id === 'G').parentId, 'M', 'G still child of M (not listed)');
}

console.log(failed === 0 ? '\nAll 4.7 checks passed.' : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
