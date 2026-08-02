/**
 * Verification for ticket 3.1 — Shared assembly pipeline (Plain Text).
 * Run: node scripts/verify-assembly-3.1.mjs
 */
import {
  assemble,
  getReachableNodes,
  orderNodesForAssembly,
  topologicalSort,
  getNodeIndentDepth,
  normalizeDocumentType,
  resolveHeadAssemblySettings,
  buildAssemblyItems
} from '../src/model/assembler.js';
import { translatePlain, indentText } from '../src/model/translators/plain.js';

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

// ── helpers ────────────────────────────────────────────
function baseProject(overrides = {}) {
  return {
    version: 2,
    name: 'test',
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

// ── 1. Head excluded ───────────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, content: 'SHOULD_NOT_APPEAR', title: 'File' }),
      node('a', { content: 'alpha', position: { x: 0, y: 100 } })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  eq(out, 'alpha', 'Head content never appears in output');
  assert(!out.includes('SHOULD_NOT_APPEAR'), 'Head body excluded');
  assert(!out.includes('File'), 'Head title not in body path when titles off');
}

// ── 2. Topo + Y-then-X ─────────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('a', { content: 'A', position: { x: 0, y: 200 } }),
      node('b', { content: 'B', position: { x: 0, y: 100 } }),
      node('c', { content: 'C', position: { x: 50, y: 100 } })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'b' }
      // b and c both indegree 0 among {b,c} if only h1→b — add free c via second edge
    ]
  });
  // Chain: h1 → b → a, free spatial: also h1→c would make both children of head path
  p.edges = [
    { id: 'e1', source: 'h1', target: 'b' },
    { id: 'e2', source: 'b', target: 'a' },
    { id: 'e3', source: 'h1', target: 'c' }
  ];
  // c has incoming from h1 — but h1 can only have one out. Fix: linear h1→b→a and separate.
  // Re-do: h1 → b, and among unreachable... need linear chain with spatial tie-break.
  p.edges = [
    { id: 'e1', source: 'h1', target: 'b' },
    { id: 'e2', source: 'b', target: 'a' }
  ];
  // only b,a reachable; order b then a
  const order = orderNodesForAssembly(p, getReachableNodes(p));
  eq(order.join(','), 'b,a', 'Linear chain order follows edges');
  eq(assemble(p), 'B\n\nA', 'Double spacing between nodes');
}

// ── 3. Spatial tie-break Y then X ──────────────────────
// (3.6: plain indent requires Head plainIndentHelp; depth still from hierarchy)
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        settings: { plainIndentHelp: true }
      }),
      // both indegree 0 if connected from head... head has one out only.
      // Use disconnected siblings under container via sole-child / multi with edges.
      node('c', {
        isContainer: true,
        content: 'wrap',
        children: ['x', 'y'],
        position: { x: 0, y: 50 }
      }),
      node('x', {
        content: 'X',
        parentId: 'c',
        position: { x: 100, y: 200 }
      }),
      node('y', {
        content: 'Y',
        parentId: 'c',
        position: { x: 0, y: 100 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'c' },
      { id: 'e2', source: 'y', target: 'x' }
    ]
  });
  const out = assemble(p);
  // container content, then children topo: y→x so Y then X, both first-line indented
  eq(out, 'wrap\n\n  Y\n\n  X', 'Container + indented children (topo + depth)');
}

// ── 4. applyIndentation off ────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        settings: { plainIndentHelp: true }
      }),
      node('c', {
        isContainer: true,
        content: 'group',
        children: ['kid'],
        applyIndentation: false,
        position: { x: 0, y: 50 }
      }),
      node('kid', {
        content: 'child',
        parentId: 'c',
        position: { x: 0, y: 100 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), 'group\n\nchild', 'applyIndentation false → no child indent');
  eq(getNodeIndentDepth(p, 'kid'), 0, 'indent depth 0 when parent skips indent');
}

// ── 5. Content never altered ───────────────────────────
{
  const weird = '  { "a": 1 }\n  // keep me\n\ttab';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('a', { content: weird, position: { x: 0, y: 100 } })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), weird, 'Free-form content is never re-parsed or altered');
}

// ── 6. Head indent size + spacing settings ─────────────
{
  const p = baseProject({
    showTitlesInCodeView: true,
    nodes: [
      node('h1', {
        isHead: true,
        settings: {
          codeSpacing: 'single',
          indentSize: 4,
          plainIndentHelp: true
        }
      }),
      node('c', {
        isContainer: true,
        title: 'Box',
        content: 'parent',
        children: ['k'],
        position: { x: 0, y: 50 }
      }),
      node('k', {
        content: 'kid',
        parentId: 'c',
        position: { x: 0, y: 100 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  const settings = resolveHeadAssemblySettings(p);
  eq(settings.codeSpacing, 'single', 'Head settings codeSpacing');
  eq(settings.indentSize, 4, 'Head settings indentSize 4');
  eq(
    assemble(p),
    '// Box\nparent\n    kid',
    'Single spacing + 4-space indent + title'
  );
}

// ── 7. Migrate project.codeSpacing when Head has no setting ─
{
  const p = baseProject({
    codeSpacing: 'single',
    nodes: [
      node('h1', { isHead: true, settings: {} }),
      node('a', { content: 'one', position: { x: 0, y: 10 } }),
      node('b', { content: 'two', position: { x: 0, y: 20 } })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  });
  eq(assemble(p), 'one\ntwo', 'Falls back to project.codeSpacing when Head unset');
}

// ── 8. documentType dispatch + aliases ─────────────────
{
  eq(normalizeDocumentType('text'), 'plain', 'text → plain');
  eq(normalizeDocumentType('PLAIN'), 'plain', 'PLAIN → plain');
  eq(normalizeDocumentType('json'), 'json', 'json stays');
  // json uses JSON translator (3.2)
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', { title: 'k', content: 'x', position: { x: 0, y: 10 } })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), '{\n  "k": x\n}', 'json type uses JSON translator (3.2)');
}

// ── 9. Orphans not reachable ───────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true }),
      node('a', { content: 'on-path', position: { x: 0, y: 10 } }),
      node('orphan', { content: 'ORPHAN', position: { x: 0, y: 99 } })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const r = getReachableNodes(p);
  assert(r.has('a') && !r.has('orphan'), 'Orphan not reachable');
  assert(!assemble(p).includes('ORPHAN'), 'Orphan never in Code View');
}

// ── 10. indentText unit ────────────────────────────────
{
  eq(indentText('hi', 1, '    '), '    hi', 'indentText respects unit');
  eq(indentText('a\n\nb', 1, '  '), '  a\n\n  b', 'empty lines stay empty');
}

// ── 11. translatePlain pure ────────────────────────────
{
  const text = translatePlain(
    [
      { id: '1', content: 'a', indentDepth: 0 },
      { id: '2', content: 'b', indentDepth: 1 }
    ],
    {
      spacing: 'double',
      indentSize: 2,
      showTitles: false,
      plainIndentHelp: true
    }
  );
  eq(text, 'a\n\n  b', 'translatePlain standalone');
}

// ── 12. Nested depth with applyIndentation mix ─────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        settings: { plainIndentHelp: true }
      }),
      node('outer', {
        isContainer: true,
        content: 'O',
        children: ['inner'],
        position: { x: 0, y: 10 }
      }),
      node('inner', {
        isContainer: true,
        content: 'I',
        parentId: 'outer',
        children: ['leaf'],
        applyIndentation: false,
        position: { x: 0, y: 20 }
      }),
      node('leaf', {
        content: 'L',
        parentId: 'inner',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'outer' }]
  });
  // outer applies indent → inner depth 1; inner does not → leaf depth still 1
  eq(getNodeIndentDepth(p, 'inner'), 1, 'inner under outer = depth 1');
  eq(getNodeIndentDepth(p, 'leaf'), 1, 'leaf skips non-indenting inner');
  eq(assemble(p), 'O\n\n  I\n\n  L', 'nested mix indent');
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
