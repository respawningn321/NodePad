/**
 * Verification for ticket 4.6 — performance with moderately large graphs.
 * Run: node scripts/verify-assembly-4.6.mjs
 *
 * Measures pure-logic hot paths (no DOM): reachability + assemble at ~150 nodes.
 * Correctness of reachability must match the pre-optimization contract.
 */
import {
  assemble,
  getReachableNodes,
  isNodeInactiveStyle
} from '../src/model/assembler.js';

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
    content: opts.content ?? `// body ${id}\nconst x = ${JSON.stringify(id)};`,
    position: opts.position || { x: 0, y: 0 },
    width: 320,
    height: 160,
    collapsed: false,
    isHead: !!opts.isHead,
    documentType: opts.documentType || 'plain',
    isContainer: !!opts.isContainer,
    parentId: opts.parentId ?? null,
    children: opts.children || [],
    applyIndentation: true,
    settings: {}
  };
}

/**
 * Build a moderately large graph: 1 Head + N chain nodes + some orphans + containers.
 * Target scale: ~150 nodes, ~140 edges.
 */
function buildModerateGraph(n = 150) {
  const nodes = [node('h1', { isHead: true, documentType: 'plain', title: 'main' })];
  const edges = [];
  // Main chain under head
  let prev = 'h1';
  const chainLen = Math.floor(n * 0.7);
  for (let i = 0; i < chainLen; i++) {
    const id = `n${i}`;
    nodes.push(
      node(id, {
        position: { x: (i % 10) * 40, y: i * 20 },
        content: `line ${i}\n// pad\nfunction f${i}() { return ${i}; }`
      })
    );
    edges.push({ id: `e${i}`, source: prev, target: id });
    prev = id;
  }
  // Container with a few children on path
  const kids = ['ck0', 'ck1', 'ck2'];
  nodes.push(
    node('c1', {
      isContainer: true,
      children: kids,
      position: { x: 500, y: 100 }
    })
  );
  edges.push({ id: 'ec', source: prev, target: 'c1' });
  for (let i = 0; i < kids.length; i++) {
    nodes.push(node(kids[i], { parentId: 'c1', content: `child ${i}` }));
    if (i === 0) {
      edges.push({ id: `eck${i}`, source: 'c1', target: kids[i] });
    } else {
      edges.push({ id: `eck${i}`, source: kids[i - 1], target: kids[i] });
    }
  }
  // Orphans (inactive)
  const orphanStart = nodes.length;
  while (nodes.length < n) {
    const id = `o${nodes.length}`;
    nodes.push(node(id, { content: 'orphan' }));
  }
  const orphanCount = nodes.length - orphanStart;

  return {
    version: 2,
    name: 'perf',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'single',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes,
    edges,
    _meta: { chainLen, orphanCount }
  };
}

// ── Small correctness fixture (container orphans) ──
{
  const project = {
    version: 2,
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      node('h1', { isHead: true }),
      node('c', { isContainer: true, children: ['a', 'b', 'orphan'] }),
      node('a', { parentId: 'c' }),
      node('b', { parentId: 'c' }),
      node('orphan', { parentId: 'c' })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'c' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  };
  const r = getReachableNodes(project);
  assert(r.has('h1') && r.has('c'), 'container on path reachable');
  assert(r.has('a') && r.has('b'), 'linked siblings reachable');
  assert(!r.has('orphan'), 'orphan sibling not reachable');
  assert(isNodeInactiveStyle(project.nodes.find(n => n.id === 'orphan'), r), 'orphan inactive style');
}

// ── Moderate scale timing ──
const TARGET_N = 150;
const project = buildModerateGraph(TARGET_N);
assert(project.nodes.length === TARGET_N, `graph has ${TARGET_N} nodes (got ${project.nodes.length})`);
assert(project.edges.length >= 100, `graph has ≥100 edges (got ${project.edges.length})`);

const WARMUP = 5;
const RUNS = 40;

for (let i = 0; i < WARMUP; i++) {
  getReachableNodes(project);
  assemble(project);
}

function bench(fn, runs) {
  const t0 = performance.now();
  let last;
  for (let i = 0; i < runs; i++) last = fn();
  const t1 = performance.now();
  return { ms: t1 - t0, avg: (t1 - t0) / runs, last };
}

const reachBench = bench(() => getReachableNodes(project), RUNS);
const assembleBench = bench(() => assemble(project), RUNS);
// Shared reachable path (as renderAll does)
const sharedBench = bench(() => {
  const r = getReachableNodes(project);
  return assemble(project, { reachable: r });
}, RUNS);

const reachable = reachBench.last;
assert(reachable.has('h1'), 'head reachable at scale');
assert(reachable.has('n0'), 'first chain node reachable');
assert(reachable.has(`n${project._meta.chainLen - 1}`), 'last chain node reachable');
assert(reachable.has('c1') && reachable.has('ck0'), 'container path at scale');
assert(!reachable.has(`o${TARGET_N - 1}`), 'last orphan not reachable');

const code = assembleBench.last;
assert(typeof code === 'string' && code.length > 100, 'assemble produces substantial output');
assert(!code.includes('orphan'), 'orphans not in assembled output');

// Budget: pure-logic hot paths must stay well under multi-second freezes.
// Thresholds are intentionally generous (CI / slow CPUs) but catch O(n²) regressions.
const REACH_AVG_MS = 15;
const ASSEMBLE_AVG_MS = 80;
assert(
  reachBench.avg < REACH_AVG_MS,
  `getReachableNodes avg ${reachBench.avg.toFixed(3)}ms < ${REACH_AVG_MS}ms (${TARGET_N} nodes)`
);
assert(
  assembleBench.avg < ASSEMBLE_AVG_MS,
  `assemble avg ${assembleBench.avg.toFixed(3)}ms < ${ASSEMBLE_AVG_MS}ms (${TARGET_N} nodes)`
);

console.log('\n── Timing summary (ticket 4.6) ──');
console.log(
  `nodes=${TARGET_N} edges=${project.edges.length} reachable=${reachable.size} runs=${RUNS}`
);
console.log(
  `getReachableNodes: total ${reachBench.ms.toFixed(2)}ms, avg ${reachBench.avg.toFixed(3)}ms`
);
console.log(
  `assemble:          total ${assembleBench.ms.toFixed(2)}ms, avg ${assembleBench.avg.toFixed(3)}ms`
);
console.log(
  `reach+assemble:    total ${sharedBench.ms.toFixed(2)}ms, avg ${sharedBench.avg.toFixed(3)}ms`
);

if (failed > 0) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log('\nAll 4.6 performance checks passed.');
