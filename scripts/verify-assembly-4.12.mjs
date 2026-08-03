/**
 * Verification for ticket 4.12 — restore insert node onto connection by drag.
 * Run: node scripts/verify-assembly-4.12.mjs
 *
 * Seams: insertNodeOnEdge, doInsertNodeOnEdge, findEdgeNearNode / findEdgeNearPoint,
 * deleteEdge (sever stays separate).
 */
import {
  insertNodeOnEdge,
  deleteEdge,
  syncEdgeIdCounterFromProject
} from '../src/model/edge.js';
import {
  findEdgeNearPoint,
  findEdgeNearNode,
  insertHitSamplesForNode
} from '../src/view/connectionLayer.js';
import {
  setState,
  getState,
  doInsertNodeOnEdge,
  doDeleteEdge,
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

function node(id, opts = {}) {
  return {
    id,
    title: opts.title ?? id,
    content: opts.content ?? '',
    position: opts.position || { x: 0, y: 0 },
    width: opts.width ?? 320,
    height: opts.height ?? 160,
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

function baseProject(overrides = {}) {
  return {
    version: 2,
    name: 'test-4.12',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [],
    edges: [],
    ...overrides
  };
}

function hasEdge(project, source, target) {
  return project.edges.some(e => e.source === source && e.target === target);
}

function edgeIds(project) {
  return project.edges.map(e => `${e.source}→${e.target}`).sort().join(' ');
}

// ════════════════════════════════════════════════════════
// 1. Model: A→B becomes A→node→B; original edge gone
// ════════════════════════════════════════════════════════
{
  const p = {
    nodes: [
      node('h1', { isHead: true }),
      node('a', { content: 'A' }),
      node('b', { content: 'B' }),
      node('m', { content: 'MID' })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  };
  syncEdgeIdCounterFromProject(p);
  const r = insertNodeOnEdge(p, 'm', 'e2');
  assert(r.ok === true, 'insert: ok');
  assert(r.sourceId === 'a' && r.targetId === 'b', 'insert: returns endpoints');
  assert(!hasEdge(p, 'a', 'b'), 'insert: original A→B removed');
  assert(hasEdge(p, 'a', 'm') && hasEdge(p, 'm', 'b'), 'insert: A→m and m→B exist');
  assert(p.edges.length === 3, 'insert: three edges total (Head→A, A→m, m→B)');
}

// ════════════════════════════════════════════════════════
// 2. Validation failures do not sever
// ════════════════════════════════════════════════════════
{
  const p = {
    nodes: [
      node('h1', { isHead: true }),
      node('a'),
      node('b'),
      node('m'),
      node('hx', { isHead: true })
    ],
    edges: [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'm', target: 'a' } // m already has out
    ]
  };
  syncEdgeIdCounterFromProject(p);
  const before = JSON.stringify(p.edges);

  let r = insertNodeOnEdge(p, 'hx', 'e1');
  assert(r.ok === false && /Head/i.test(r.reason || ''), 'reject: Head cannot insert');
  assert(JSON.stringify(p.edges) === before, 'reject Head: edges unchanged');

  r = insertNodeOnEdge(p, 'm', 'e1');
  assert(r.ok === false && /outgoing|incoming|already/i.test(r.reason || ''), 'reject: already connected');
  assert(JSON.stringify(p.edges) === before, 'reject connected: edges unchanged');

  r = insertNodeOnEdge(p, 'm', 'nope');
  assert(r.ok === false && /not found/i.test(r.reason || ''), 'reject: missing edge');
  assert(hasEdge(p, 'a', 'b'), 'reject missing: A→B still present (not severed)');
}

// ════════════════════════════════════════════════════════
// 3. Sever (deleteEdge) only removes the edge — not insert
// ════════════════════════════════════════════════════════
{
  const p = {
    nodes: [node('a'), node('b'), node('m')],
    edges: [{ id: 'e1', source: 'a', target: 'b' }]
  };
  deleteEdge(p, 'e1');
  assert(p.edges.length === 0, 'sever: edge gone');
  assert(!hasEdge(p, 'a', 'm') && !hasEdge(p, 'm', 'b'), 'sever: no insert edges created');
}

// ════════════════════════════════════════════════════════
// 4. Hit-test: node body over mid-segment (cursor on title bar)
// ════════════════════════════════════════════════════════
{
  // A bottom y=260; B top y=560; curve mid ~410. Free node centered on mid.
  const a = node('a', { position: { x: 100, y: 100 } });
  const b = node('b', { position: { x: 100, y: 560 } });
  const m = node('m', { position: { x: 100, y: 410 - 80 } });
  const project = {
    nodes: [a, b, m],
    edges: [{ id: 'e2', source: 'a', target: 'b' }]
  };
  const cursorTitle = {
    x: m.position.x + m.width / 2,
    y: m.position.y + 18
  };
  // Offset node slightly so pure cursor may miss the vertical spine
  const mOff = node('mOff', {
    position: { x: 100 + 70, y: 410 - 80 }
  });
  const projectOff = {
    nodes: [a, b, mOff],
    edges: [{ id: 'e2', source: 'a', target: 'b' }]
  };
  const cursorOff = {
    x: mOff.position.x + mOff.width / 2,
    y: mOff.position.y + 18
  };

  assert(
    findEdgeNearNode(project, m, cursorTitle, 36) === 'e2',
    'hit: centered node body finds edge (title-bar cursor)'
  );
  assert(
    insertHitSamplesForNode(m, cursorTitle).length >= 4,
    'hit: samples include cursor + body points'
  );
  assert(
    findEdgeNearNode(projectOff, mOff, cursorOff, 36) === 'e2',
    'hit: horizontally offset node body still finds edge'
  );
  // Cursor alone on far offset can miss — documents why body samples matter
  const cursorOnly = findEdgeNearPoint(
    projectOff,
    cursorOff.x,
    cursorOff.y,
    22
  );
  assert(
    cursorOnly === 'e2' || cursorOnly === null,
    'hit: cursor-only may miss when offset (non-fatal either way)'
  );
  if (cursorOnly === null) {
    console.log('ok: hit: cursor-only missed offset case (body samples required)');
  } else {
    console.log('ok: hit: cursor-only still found edge in this geometry');
  }
}

// ════════════════════════════════════════════════════════
// 5. doInsertNodeOnEdge: normal free chain
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('a', { content: 'A', position: { x: 0, y: 80 } }),
        node('b', { content: 'B', position: { x: 0, y: 400 } }),
        node('m', { content: 'MID', position: { x: 0, y: 220 } })
      ],
      edges: [
        { id: 'e1', source: 'h1', target: 'a' },
        { id: 'e2', source: 'a', target: 'b' }
      ]
    })
  );
  const r = doInsertNodeOnEdge('m', 'e2');
  assert(r.ok === true, 'state normal: insert ok');
  const st = getState();
  assert(!hasEdge(st, 'a', 'b'), 'state normal: A→B gone');
  assert(hasEdge(st, 'a', 'm') && hasEdge(st, 'm', 'b'), 'state normal: A→m→B');
  assert(
    st.nodes.find(n => n.id === 'm').parentId == null,
    'state normal: free node stays unparented'
  );
}

// ════════════════════════════════════════════════════════
// 6. Sibling edge inside container: nest inserted node
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('box', {
          isContainer: true,
          children: ['a', 'b'],
          position: { x: 0, y: 40 }
        }),
        node('a', { parentId: 'box', content: 'A', position: { x: 20, y: 80 } }),
        node('b', { parentId: 'box', content: 'B', position: { x: 20, y: 300 } }),
        node('m', { content: 'MID', position: { x: 200, y: 180 } })
      ],
      edges: [
        { id: 'e1', source: 'h1', target: 'box' },
        { id: 'e2', source: 'a', target: 'b' }
      ]
    })
  );
  const r = doInsertNodeOnEdge('m', 'e2');
  assert(r.ok === true, 'siblings: insert ok');
  const st = getState();
  assert(hasEdge(st, 'a', 'm') && hasEdge(st, 'm', 'b'), 'siblings: a→m→b');
  assert(!hasEdge(st, 'a', 'b'), 'siblings: a→b gone');
  assert(
    st.nodes.find(n => n.id === 'm').parentId === 'box',
    'siblings: inserted node nested into shared parent'
  );
  assert(
    (st.nodes.find(n => n.id === 'box').children || []).includes('m'),
    'siblings: box.children includes m'
  );
}

// ════════════════════════════════════════════════════════
// 7. External container→container: do NOT nest into source
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('ca', {
          isContainer: true,
          content: 'A',
          children: ['a1'],
          position: { x: 0, y: 80 }
        }),
        node('a1', { parentId: 'ca', content: 'a1' }),
        node('cb', {
          isContainer: true,
          content: 'B',
          children: ['b1'],
          position: { x: 0, y: 400 }
        }),
        node('b1', { parentId: 'cb', content: 'b1' }),
        node('m', { content: 'MID', position: { x: 0, y: 240 } })
      ],
      edges: [
        { id: 'e1', source: 'h1', target: 'ca' },
        { id: 'e2', source: 'ca', target: 'cb' }
      ]
    })
  );
  const r = doInsertNodeOnEdge('m', 'e2');
  assert(r.ok === true, 'containers: insert ok');
  const st = getState();
  assert(hasEdge(st, 'ca', 'm') && hasEdge(st, 'm', 'cb'), 'containers: ca→m→cb');
  assert(!hasEdge(st, 'ca', 'cb'), 'containers: ca→cb gone');
  assert(
    st.nodes.find(n => n.id === 'm').parentId == null,
    'containers: m not reparented into ca (external chain)'
  );
  assert(
    !(st.nodes.find(n => n.id === 'ca').children || []).includes('m'),
    'containers: ca.children unchanged'
  );
}

// ════════════════════════════════════════════════════════
// 8. doDeleteEdge still only severs (no accidental insert)
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('a'),
        node('b'),
        node('m')
      ],
      edges: [
        { id: 'e1', source: 'h1', target: 'a' },
        { id: 'e2', source: 'a', target: 'b' }
      ]
    })
  );
  assert(doDeleteEdge('e2'), 'scissor: deletes edge');
  const st = getState();
  assert(!hasEdge(st, 'a', 'b'), 'scissor: A→B gone');
  assert(!hasEdge(st, 'a', 'm') && !hasEdge(st, 'm', 'b'), 'scissor: no insert side effects');
}

// ════════════════════════════════════════════════════════
// 9. Failed doInsert does not leave half-broken graph
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('a'),
        node('b'),
        node('m')
      ],
      edges: [
        { id: 'e1', source: 'h1', target: 'a' },
        { id: 'e2', source: 'a', target: 'b' },
        { id: 'e3', source: 'm', target: 'h1' } // invalid-ish but m has out
      ]
    })
  );
  // Fix: m has outgoing so insert must fail; give m an out that is valid
  getState().edges = [
    { id: 'e1', source: 'h1', target: 'a' },
    { id: 'e2', source: 'a', target: 'b' },
    { id: 'e3', source: 'm', target: 'a' }
  ];
  // Wait - a already has in from h1, so e3 target a invalid for max-one-in...
  // Just mark m with out to free node c
  getState().nodes.push(node('c'));
  getState().edges = [
    { id: 'e1', source: 'h1', target: 'a' },
    { id: 'e2', source: 'a', target: 'b' },
    { id: 'e3', source: 'm', target: 'c' }
  ];
  const before = edgeIds(getState());
  const r = doInsertNodeOnEdge('m', 'e2');
  assert(r.ok === false, 'failed insert: refused');
  assert(edgeIds(getState()) === before, 'failed insert: graph unchanged');
  assert(hasEdge(getState(), 'a', 'b'), 'failed insert: A→B not severed');
}

// ════════════════════════════════════════════════════════
// 10. Undo restores pre-insert edges (gesture snapshot)
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('a', { content: 'A' }),
        node('b', { content: 'B' }),
        node('m', { content: 'MID' })
      ],
      edges: [
        { id: 'e1', source: 'h1', target: 'a' },
        { id: 'e2', source: 'a', target: 'b' }
      ]
    })
  );
  beginGesture(); // same as drag start
  const r = doInsertNodeOnEdge('m', 'e2', { withUndo: false });
  assert(r.ok === true, 'undo path: insert ok inside gesture');
  assert(hasEdge(getState(), 'a', 'm'), 'undo path: inserted');
  assert(undo() !== false, 'undo: runs');
  const st = getState();
  assert(hasEdge(st, 'a', 'b'), 'undo: restores A→B');
  assert(
    !hasEdge(st, 'a', 'm') && !hasEdge(st, 'm', 'b'),
    'undo: removes insert edges'
  );
}

console.log('');
if (failed > 0) {
  console.error(`${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('All 4.12 checks passed');
