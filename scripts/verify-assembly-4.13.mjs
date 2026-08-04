/**
 * Verification for ticket 4.13 — multi-select drag-onto container parenting.
 * Run: node scripts/verify-assembly-4.13.mjs
 *
 * Seams: doReparentOntoInGesture (single regression), doReparentManyOntoInGesture
 * (batch nest), wouldCreateHierarchyCycle / attachChild chain+rewire, undo.
 */
import {
  wouldCreateHierarchyCycle,
  getDescendantIds,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H
} from '../src/model/hierarchy.js';
import {
  setState,
  getState,
  doReparentOntoInGesture,
  doReparentManyOntoInGesture,
  doUnparentIfOutsideInGesture,
  doInsertNodeOnEdge,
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

/** Free nodes A, B, C and free target T. Optional chain A→B. */
function freeTrio(opts = {}) {
  const withChain = opts.withChain !== false;
  const T = node('T', {
    position: { x: 0, y: 0 },
    width: 400,
    height: 300
  });
  const A = node('A', { position: { x: 500, y: 40 } });
  const B = node('B', { position: { x: 500, y: 220 } });
  const C = node('C', { position: { x: 500, y: 400 } });
  return {
    version: 2,
    name: '4.13',
    activeHeadId: null,
    openTabIds: [],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    nodes: [T, A, B, C],
    edges: withChain
      ? [
          { id: 'eAB', source: 'A', target: 'B' },
          { id: 'eBC', source: 'B', target: 'C' }
        ]
      : [],
    viewport: { x: 0, y: 0, zoom: 1 }
  };
}

function load(proj) {
  setState(JSON.parse(JSON.stringify(proj)));
}

function parentOf(id) {
  return getState().nodes.find(n => n.id === id)?.parentId ?? null;
}

function childrenOf(id) {
  return getState().nodes.find(n => n.id === id)?.children?.slice() || [];
}

// ─── single-node drag-onto (regression) ────────────────────────────────────

{
  load(freeTrio({ withChain: false }));
  const result = doReparentOntoInGesture('A', 'T');
  assert(result.ok, 'single nest ok');
  eq(parentOf('A'), 'T', 'A parent is T');
  assert(getState().nodes.find(n => n.id === 'T').isContainer, 'T becomes container');
  assert(childrenOf('T').includes('A'), 'A in T.children');
}

// ─── multi-select free nodes all nest under target ─────────────────────────

{
  load(freeTrio({ withChain: false }));
  const result = doReparentManyOntoInGesture(['A', 'B', 'C'], 'T');
  assert(result.ok, 'multi nest free nodes ok');
  eq(result.count, 3, 'count 3');
  eq(parentOf('A'), 'T', 'A under T');
  eq(parentOf('B'), 'T', 'B under T');
  eq(parentOf('C'), 'T', 'C under T');
  assert(getState().nodes.find(n => n.id === 'T').isContainer, 'T is container after multi');
  const kids = childrenOf('T');
  assert(kids.includes('A') && kids.includes('B') && kids.includes('C'), 'all in children[]');
}

// ─── multi with existing chain: sibling edges kept, external rewired ───────

{
  load(freeTrio({ withChain: true }));
  // Add external edge into A from outside free node X
  const st = getState();
  st.nodes.push(node('X', { position: { x: 800, y: 40 } }));
  st.edges.push({ id: 'eXA', source: 'X', target: 'A' });

  const result = doReparentManyOntoInGesture(['A', 'B', 'C'], 'T');
  assert(result.ok, 'multi nest chained free ok');
  const after = getState();
  // Internal sibling chain should remain among children
  assert(
    after.edges.some(e => e.source === 'A' && e.target === 'B'),
    'A→B sibling edge kept after nest'
  );
  assert(
    after.edges.some(e => e.source === 'B' && e.target === 'C'),
    'B→C sibling edge kept after nest'
  );
  // External X→A should rewire to X→T (parent owns external I/O)
  assert(
    after.edges.some(e => e.source === 'X' && e.target === 'T'),
    'external in-edge rewired to parent T'
  );
  assert(
    !after.edges.some(e => e.source === 'X' && e.target === 'A'),
    'external no longer targets child A'
  );
}

// ─── already-nested nodes reparent to new target ───────────────────────────

{
  const P = node('P', {
    isContainer: true,
    children: ['A', 'B'],
    position: { x: 0, y: 0 },
    width: 400,
    height: 400
  });
  const T = node('T', {
    position: { x: 500, y: 0 },
    width: 400,
    height: 300
  });
  const A = node('A', { parentId: 'P', position: { x: 40, y: 120 } });
  const B = node('B', { parentId: 'P', position: { x: 40, y: 220 } });
  load({
    version: 2,
    name: '4.13-renest',
    activeHeadId: null,
    openTabIds: [],
    nodes: [P, T, A, B],
    edges: [{ id: 'eAB', source: 'A', target: 'B' }],
    viewport: { x: 0, y: 0, zoom: 1 }
  });
  const result = doReparentManyOntoInGesture(['A', 'B'], 'T');
  assert(result.ok, 'reparent multi from old container ok');
  eq(parentOf('A'), 'T', 'A now under T');
  eq(parentOf('B'), 'T', 'B now under T');
  assert(!childrenOf('P').includes('A'), 'A left P');
  assert(!childrenOf('P').includes('B'), 'B left P');
  assert(childrenOf('T').includes('A') && childrenOf('T').includes('B'), 'both under T');
}

// ─── illegal: nest into own descendant → refuse, no half apply ─────────────

{
  // A is free container with child G; try nest A+something onto G
  const A = node('A', {
    isContainer: true,
    children: ['G'],
    position: { x: 0, y: 0 },
    width: 300,
    height: 300
  });
  const G = node('G', { parentId: 'A', position: { x: 40, y: 100 } });
  const B = node('B', { position: { x: 400, y: 40 } });
  load({
    version: 2,
    name: '4.13-cycle',
    activeHeadId: null,
    openTabIds: [],
    nodes: [A, G, B],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 }
  });
  assert(
    wouldCreateHierarchyCycle(getState(), 'A', 'G'),
    'cycle helper flags A→G'
  );
  const result = doReparentManyOntoInGesture(['A', 'B'], 'G');
  assert(!result.ok, 'illegal multi nest refused');
  assert(
    /descendant/i.test(result.reason || ''),
    'clear toast reason for illegal nest'
  );
  eq(parentOf('A'), null, 'A unchanged (no half apply)');
  eq(parentOf('B'), null, 'B unchanged (no half apply)');
  eq(parentOf('G'), 'A', 'G still child of A');
}

// ─── single via batch API (length-1) matches single path ───────────────────

{
  load(freeTrio({ withChain: false }));
  const result = doReparentManyOntoInGesture(['A'], 'T');
  assert(result.ok, 'batch API length-1 ok');
  eq(result.count, 1, 'batch length-1 count');
  eq(parentOf('A'), 'T', 'batch length-1 nests A');
}

// ─── does not nest expanded descendants not in intentional list ────────────

{
  // Select only M (container); G is descendant that would move with drag expand.
  // Nest intentional [M] onto T — G stays under M.
  const T = node('T', { position: { x: 0, y: 0 }, width: 400, height: 300 });
  const M = node('M', {
    isContainer: true,
    children: ['G'],
    position: { x: 500, y: 0 },
    width: 280,
    height: 220
  });
  const G = node('G', { parentId: 'M', position: { x: 520, y: 80 } });
  load({
    version: 2,
    name: '4.13-desc',
    activeHeadId: null,
    openTabIds: [],
    nodes: [T, M, G],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 }
  });
  // Simulate "would expand" — caller must pass intentional only
  const expanded = ['M', ...getDescendantIds(getState(), 'M')];
  assert(expanded.includes('G'), 'expanded set includes G');
  const result = doReparentManyOntoInGesture(['M'], 'T');
  assert(result.ok, 'nest container root only');
  eq(parentOf('M'), 'T', 'M under T');
  eq(parentOf('G'), 'M', 'G still under M (not intentional)');
  assert(!childrenOf('T').includes('G'), 'G not direct child of T');
}

// ─── undo restores hierarchy + edges after multi nest ──────────────────────

{
  load(freeTrio({ withChain: true }));
  beginGesture();
  doReparentManyOntoInGesture(['A', 'B'], 'T');
  assert(parentOf('A') === 'T' && parentOf('B') === 'T', 'pre-undo nested');
  undo();
  eq(parentOf('A'), null, 'undo restores A free');
  eq(parentOf('B'), null, 'undo restores B free');
  assert(
    getState().edges.some(e => e.source === 'A' && e.target === 'B'),
    'undo restores A→B'
  );
  assert(
    !getState().nodes.find(n => n.id === 'T').children.includes('A'),
    'undo clears T.children A'
  );
}

// ─── multi Shift-unparent still works (4.7 regression smoke) ───────────────

{
  const P = node('P', {
    isContainer: true,
    children: ['A', 'B', 'C'],
    position: { x: 0, y: 0 },
    width: 400,
    height: 400
  });
  const A = node('A', { parentId: 'P', position: { x: 40, y: 120 } });
  const B = node('B', { parentId: 'P', position: { x: 40, y: 200 } });
  const C = node('C', { parentId: 'P', position: { x: 40, y: 280 } });
  load({
    version: 2,
    name: '4.13-unparent-smoke',
    activeHeadId: null,
    openTabIds: [],
    nodes: [P, A, B, C],
    edges: [
      { id: 'eAB', source: 'A', target: 'B' },
      { id: 'eBC', source: 'B', target: 'C' }
    ],
    viewport: { x: 0, y: 0, zoom: 1 }
  });
  getState().nodes.find(n => n.id === 'A').position = { x: 500, y: 120 };
  getState().nodes.find(n => n.id === 'B').position = { x: 500, y: 200 };
  const result = doUnparentIfOutsideInGesture(['A', 'B'], null);
  assert(result.ok, '4.7 multi unparent still ok');
  eq(parentOf('A'), null, 'A free after unparent smoke');
  eq(parentOf('B'), null, 'B free after unparent smoke');
  eq(parentOf('C'), 'P', 'C still nested');
}

// ─── insert-on-edge single free still works (4.12 regression smoke) ────────

{
  const H = node('H', { isHead: true, position: { x: 0, y: 0 } });
  const A = node('A', { position: { x: 0, y: 200 } });
  const free = node('F', { position: { x: 200, y: 100 } });
  load({
    version: 2,
    name: '4.13-insert-smoke',
    activeHeadId: 'H',
    openTabIds: ['H'],
    nodes: [H, A, free],
    edges: [{ id: 'eHA', source: 'H', target: 'A' }],
    viewport: { x: 0, y: 0, zoom: 1 }
  });
  beginGesture();
  const result = doInsertNodeOnEdge('F', 'eHA', { withUndo: false });
  assert(result.ok, '4.12 insert-on-edge still ok');
  const edges = getState().edges;
  assert(
    edges.some(e => e.source === 'H' && e.target === 'F') &&
      edges.some(e => e.source === 'F' && e.target === 'A'),
    'F inserted H→F→A'
  );
}

// ─── already under target: multi still ok (chain append / no-op) ───────────

{
  load(freeTrio({ withChain: false }));
  doReparentOntoInGesture('A', 'T');
  const result = doReparentManyOntoInGesture(['A', 'B'], 'T');
  assert(result.ok, 'mixed already-nested + new ok');
  eq(parentOf('A'), 'T', 'A stays under T');
  eq(parentOf('B'), 'T', 'B newly under T');
}

// ─── target also in intentional list → filter self; nest remainder ─────────

{
  load(freeTrio({ withChain: false }));
  // Drop hit-test would exclude A; if called with parent in list, filter self.
  const r = doReparentManyOntoInGesture(['A', 'B'], 'A');
  assert(r.ok, 'filter self from list; nest remainder');
  eq(parentOf('B'), 'A', 'B nested under A when A was also listed');
  eq(parentOf('A'), null, 'A not parented to self');
}

// ─── empty / missing target ────────────────────────────────────────────────

{
  load(freeTrio({ withChain: false }));
  assert(
    !doReparentManyOntoInGesture(['A', 'B'], null).ok,
    'null parent refused'
  );
  assert(
    !doReparentManyOntoInGesture(['A', 'B'], 'missing').ok,
    'missing parent refused'
  );
  assert(
    !doReparentManyOntoInGesture([], 'T').ok,
    'empty list refused'
  );
}

console.log(failed === 0 ? '\nAll 4.13 checks passed.' : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
