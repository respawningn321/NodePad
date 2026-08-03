/**
 * Verification for ticket 4.11 — container-chain disconnect drops active path.
 * Run: node scripts/verify-assembly-4.11.mjs
 *
 * Seams: getReachableNodes, assemble, isNodeInactiveStyle, doDeleteEdge.
 */
import {
  assemble,
  getReachableNodes,
  isNodeInactiveStyle
} from '../src/model/assembler.js';
import {
  setState,
  getState,
  doDeleteEdge,
  tryConnect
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

function baseProject(overrides = {}) {
  return {
    version: 2,
    name: 'test-4.11',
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

function node(id, opts = {}) {
  return {
    id,
    title: opts.title ?? '',
    content: opts.content ?? '',
    position: opts.position || { x: 0, y: 0 },
    width: 320,
    height: 160,
    collapsed: false,
    isHead: !!opts.isHead,
    documentType: opts.documentType || 'plain',
    isContainer: !!opts.isContainer,
    parentId: opts.parentId ?? null,
    children: opts.children || [],
    applyIndentation: opts.applyIndentation !== false,
    settings: opts.settings || {},
    ...opts.extra
  };
}

// ════════════════════════════════════════════════════════
// 1. External chain Head → CA → CB (peers, not parented)
//    Cut CA→CB: B + nested children leave; A stays.
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('ca', {
        isContainer: true,
        content: 'UP_A',
        children: ['a1'],
        position: { x: 0, y: 80 }
      }),
      node('a1', {
        content: 'NEST_A',
        parentId: 'ca',
        position: { x: 20, y: 100 }
      }),
      node('cb', {
        isContainer: true,
        content: 'DOWN_B',
        children: ['b1'],
        position: { x: 0, y: 280 }
      }),
      node('b1', {
        content: 'NEST_B',
        parentId: 'cb',
        position: { x: 20, y: 300 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'ca' },
      { id: 'e2', source: 'ca', target: 'cb' }
    ]
  });

  let r = getReachableNodes(p);
  assert(r.has('ca') && r.has('cb') && r.has('a1') && r.has('b1'), 'external: full chain reachable before cut');
  assert(assemble(p).includes('NEST_B'), 'external: Code View includes downstream before cut');

  p.edges = p.edges.filter(e => e.id !== 'e2');
  r = getReachableNodes(p);
  assert(r.has('h1') && r.has('ca') && r.has('a1'), 'external: upstream remains after cut');
  assert(!r.has('cb') && !r.has('b1'), 'external: downstream container + children leave after cut');
  const out = assemble(p);
  assert(out.includes('NEST_A') || out.includes('UP_A'), 'external: Code View keeps upstream');
  assert(!out.includes('NEST_B') && !out.includes('DOWN_B'), 'external: Code View drops downstream');
  assert(
    isNodeInactiveStyle(p.nodes.find(n => n.id === 'cb'), r),
    'external: CB inactive style'
  );
  assert(
    isNodeInactiveStyle(p.nodes.find(n => n.id === 'b1'), r),
    'external: nested child of CB inactive style'
  );
  assert(
    !isNodeInactiveStyle(p.nodes.find(n => n.id === 'ca'), r),
    'external: CA stays active style'
  );
}

// ════════════════════════════════════════════════════════
// 2. Sibling containers inside a parent (the stuck-path bug)
//    Box children CA → CB → CC; cut CA→CB:
//    CA stays; CB, CC and their nests leave.
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('box', {
        isContainer: true,
        content: 'BOX',
        children: ['ca', 'cb', 'cc'],
        position: { x: 0, y: 40 }
      }),
      node('ca', {
        isContainer: true,
        content: 'A',
        parentId: 'box',
        children: ['a1'],
        position: { x: 20, y: 80 }
      }),
      node('cb', {
        isContainer: true,
        content: 'B',
        parentId: 'box',
        children: ['b1'],
        position: { x: 20, y: 200 }
      }),
      node('cc', {
        isContainer: true,
        content: 'C',
        parentId: 'box',
        children: ['c1'],
        position: { x: 20, y: 320 }
      }),
      node('a1', { content: 'NA', parentId: 'ca', position: { x: 40, y: 100 } }),
      node('b1', { content: 'NB', parentId: 'cb', position: { x: 40, y: 220 } }),
      node('c1', { content: 'NC', parentId: 'cc', position: { x: 40, y: 340 } })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'box' },
      { id: 'e2', source: 'ca', target: 'cb' },
      { id: 'e3', source: 'cb', target: 'cc' }
    ]
  });

  let r = getReachableNodes(p);
  assert(
    r.has('ca') && r.has('cb') && r.has('cc') && r.has('a1') && r.has('b1') && r.has('c1'),
    'siblings: full internal chain reachable before cut'
  );
  assert(assemble(p).includes('NB') && assemble(p).includes('NC'), 'siblings: Code View has mid+tail before cut');

  // Cut CA → CB (scissor / edge delete)
  p.edges = p.edges.filter(e => e.id !== 'e2');
  r = getReachableNodes(p);

  assert(r.has('box') && r.has('ca') && r.has('a1'), 'siblings: upstream CA + nest stay after cut');
  assert(
    !r.has('cb') && !r.has('cc') && !r.has('b1') && !r.has('c1'),
    'siblings: downstream CB/CC + nests leave after cut (not stuck active)'
  );

  const out = assemble(p);
  assert(out.includes('NA'), 'siblings: Code View keeps upstream nest NA');
  assert(!out.includes('NB') && !out.includes('NC'), 'siblings: Code View drops downstream nests');
  assert(
    isNodeInactiveStyle(p.nodes.find(n => n.id === 'cb'), r) &&
      isNodeInactiveStyle(p.nodes.find(n => n.id === 'b1'), r),
    'siblings: downstream inactive styling'
  );
  assert(
    !isNodeInactiveStyle(p.nodes.find(n => n.id === 'ca'), r),
    'siblings: upstream CA not dimmed'
  );
}

// ════════════════════════════════════════════════════════
// 3. Reconnect restores reachability + Code View
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('ca', {
        isContainer: true,
        content: 'A',
        children: ['a1'],
        position: { x: 0, y: 80 }
      }),
      node('a1', { content: 'ALPHA', parentId: 'ca' }),
      node('cb', {
        isContainer: true,
        content: 'B',
        children: ['b1'],
        position: { x: 0, y: 260 }
      }),
      node('b1', { content: 'BETA', parentId: 'cb' })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'ca' }]
  });

  assert(!getReachableNodes(p).has('cb'), 'reconnect: B off path before link');
  assert(!assemble(p).includes('BETA'), 'reconnect: no BETA before link');

  p.edges.push({ id: 'e2', source: 'ca', target: 'cb' });
  const r = getReachableNodes(p);
  assert(r.has('cb') && r.has('b1'), 'reconnect: CA→CB restores B + nest');
  assert(assemble(p).includes('BETA'), 'reconnect: Code View includes BETA again');
}

// ════════════════════════════════════════════════════════
// 4. doDeleteEdge entry point (same as scissor click)
//    Three siblings so upstream free-in remains after mid cut.
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('box', {
          isContainer: true,
          content: '',
          children: ['ca', 'cb', 'cc'],
          position: { x: 0, y: 40 }
        }),
        node('ca', {
          isContainer: true,
          content: 'A',
          parentId: 'box',
          children: ['a1'],
          position: { x: 20, y: 80 }
        }),
        node('cb', {
          isContainer: true,
          content: 'B',
          parentId: 'box',
          children: ['b1'],
          position: { x: 20, y: 180 }
        }),
        node('cc', {
          isContainer: true,
          content: 'C',
          parentId: 'box',
          children: ['c1'],
          position: { x: 20, y: 280 }
        }),
        node('a1', { content: 'KEEP', parentId: 'ca' }),
        node('b1', { content: 'DROP_ME', parentId: 'cb' }),
        node('c1', { content: 'DROP_TOO', parentId: 'cc' })
      ],
      edges: [
        { id: 'e1', source: 'h1', target: 'box' },
        { id: 'e2', source: 'ca', target: 'cb' },
        { id: 'e3', source: 'cb', target: 'cc' }
      ]
    })
  );

  assert(doDeleteEdge('e2'), 'doDeleteEdge removes CA→CB');
  const st = getState();
  const r = getReachableNodes(st);
  assert(r.has('ca') && r.has('a1'), 'doDeleteEdge: upstream stays');
  assert(
    !r.has('cb') && !r.has('b1') && !r.has('cc') && !r.has('c1'),
    'doDeleteEdge: downstream leaves'
  );
  const code = assemble(st);
  assert(code.includes('KEEP'), 'doDeleteEdge: Code View keeps upstream nest');
  assert(
    !code.includes('DROP_ME') && !code.includes('DROP_TOO'),
    'doDeleteEdge: Code View drops downstream nest'
  );
}

// ════════════════════════════════════════════════════════
// 5. Two-sibling cut: both become unlinked orphans (4.2)
//    Upstream singleton with no remaining sibling edge is out —
//    external Head→node path still keeps free-standing upstream.
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('box', {
        isContainer: true,
        children: ['ca', 'cb'],
        position: { x: 0, y: 40 }
      }),
      node('ca', {
        isContainer: true,
        content: 'A',
        parentId: 'box',
        children: ['a1'],
        position: { x: 20, y: 80 }
      }),
      node('cb', {
        isContainer: true,
        content: 'B',
        parentId: 'box',
        children: ['b1'],
        position: { x: 20, y: 220 }
      }),
      node('a1', { content: 'A1', parentId: 'ca' }),
      node('b1', { content: 'B1', parentId: 'cb' })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'box' },
      { id: 'e2', source: 'ca', target: 'cb' }
    ]
  });

  p.edges = p.edges.filter(e => e.id !== 'e2');
  const r = getReachableNodes(p);
  // No sibling edges remain → multi-child orphan rule: neither child chain
  assert(!r.has('ca') && !r.has('cb'), 'two-sibling cut: both internal containers leave (orphan rule)');
  assert(!r.has('a1') && !r.has('b1'), 'two-sibling cut: nests leave');
  assert(r.has('box'), 'two-sibling cut: parent container stays');
  const out = assemble(p);
  assert(!out.includes('A1') && !out.includes('B1'), 'two-sibling cut: Code View empty of child content');
}

// ════════════════════════════════════════════════════════
// 6. Orphan sibling still excluded when chain remains (4.2 / 4.6)
//    Orphan listed after chain kids; chain free-in is spatial entry.
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('c', {
        isContainer: true,
        children: ['a', 'b', 'orphan'],
        position: { x: 0, y: 40 }
      }),
      node('a', { parentId: 'c', content: 'A', position: { x: 0, y: 80 } }),
      node('b', { parentId: 'c', content: 'B', position: { x: 0, y: 160 } }),
      node('orphan', {
        parentId: 'c',
        content: 'ORPHAN_XYZ',
        position: { x: 0, y: 240 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'c' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  });
  const r = getReachableNodes(p);
  assert(r.has('a') && r.has('b'), 'orphan sibling: linked chain still reachable');
  assert(!r.has('orphan'), 'orphan sibling: unlinked child excluded from active path');
  assert(!assemble(p).includes('ORPHAN_XYZ'), 'orphan sibling: not in Code View');
}

// ════════════════════════════════════════════════════════
// 7. Head→B reconnect path (ticket AC)
// ════════════════════════════════════════════════════════
{
  setState(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('cb', {
          isContainer: true,
          content: 'B',
          children: ['b1'],
          position: { x: 0, y: 200 }
        }),
        node('b1', { content: 'FROM_HEAD', parentId: 'cb' })
      ],
      edges: []
    })
  );
  assert(!getReachableNodes(getState()).has('cb'), 'Head→B: off before connect');
  const connectResult = tryConnect('h1', 'cb');
  assert(connectResult && connectResult.ok === true, 'Head→B: tryConnect succeeds');
  const st = getState();
  assert(
    st.edges.some(e => e.source === 'h1' && e.target === 'cb'),
    'Head→B: edge present'
  );
  const r = getReachableNodes(st);
  assert(r.has('cb') && r.has('b1'), 'Head→B: restores path + nest');
  assert(assemble(st).includes('FROM_HEAD'), 'Head→B: Code View restored');
}

console.log('');
if (failed > 0) {
  console.error(`${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('All 4.11 checks passed');
