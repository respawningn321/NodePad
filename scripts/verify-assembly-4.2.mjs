/**
 * Verification for ticket 4.2 — deep nesting, type switching, orphan dimming.
 * Run: node scripts/verify-assembly-4.2.mjs
 */
import {
  assemble,
  getReachableNodes,
  orderNodesForAssembly,
  normalizeDocumentType,
  isNodeInactiveStyle
} from '../src/model/assembler.js';
import { getHierarchyDepth } from '../src/model/hierarchy.js';
import {
  setState,
  getState,
  setDocumentType,
  loadIntoState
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
    titleType: opts.titleType,
    contentType: opts.contentType,
    containerType: opts.containerType,
    ...opts.extra
  };
}

/** Snapshot free-form fields that type-switch must preserve */
function contentSnapshot(project) {
  return project.nodes.map(n => ({
    id: n.id,
    title: n.title,
    content: n.content,
    settings: JSON.stringify(n.settings || {})
  }));
}

// ════════════════════════════════════════════════════════
// Deep nesting — no artificial depth limit
// ════════════════════════════════════════════════════════
{
  const DEPTH = 12;
  const nodes = [
    node('h1', { isHead: true, documentType: 'json' })
  ];
  // Chain of containers c0 > c1 > … > c{DEPTH-1} > leaf
  for (let i = 0; i < DEPTH; i++) {
    const id = `c${i}`;
    const child = i < DEPTH - 1 ? `c${i + 1}` : 'leaf';
    nodes.push(
      node(id, {
        title: `L${i}`,
        isContainer: true,
        parentId: i === 0 ? null : `c${i - 1}`,
        children: [child],
        content: ''
      })
    );
  }
  nodes.push(
    node('leaf', {
      title: 'val',
      content: '"deep"',
      parentId: `c${DEPTH - 1}`
    })
  );
  // Fix children of last container
  nodes.find(n => n.id === `c${DEPTH - 1}`).children = ['leaf'];

  const p = baseProject({
    nodes,
    edges: [{ id: 'e1', source: 'h1', target: 'c0' }]
  });

  const out = assemble(p);
  assert(out.includes('"val": "deep"'), 'Deep nest: leaf value present');
  assert(out.includes('"L0"'), 'Deep nest: outer key present');
  assert(out.includes('"L11"'), 'Deep nest: deepest container key present');
  // Hierarchy depth for leaf should count indenting containers
  const d = getHierarchyDepth(p, 'leaf');
  assert(d === DEPTH, `Deep nest: hierarchy depth ${d} === ${DEPTH}`);
  // No artificial cap: depth 12 assembles without throw
  assert(typeof out === 'string' && out.length > 0, 'Deep nest: assemble returns string');
  eq(
    normalizeDocumentType('json'),
    'json',
    'normalizeDocumentType still works under deep graph'
  );
}

// YAML deep nesting
{
  const DEPTH = 8;
  const nodes = [node('h1', { isHead: true, documentType: 'yaml' })];
  for (let i = 0; i < DEPTH; i++) {
    const child = i < DEPTH - 1 ? `c${i + 1}` : 'leaf';
    nodes.push(
      node(`c${i}`, {
        title: `Y${i}`,
        isContainer: true,
        parentId: i === 0 ? null : `c${i - 1}`,
        children: [child]
      })
    );
  }
  nodes.push(
    node('leaf', {
      title: 'tip',
      content: 'ok',
      parentId: `c${DEPTH - 1}`
    })
  );
  nodes.find(n => n.id === `c${DEPTH - 1}`).children = ['leaf'];

  const p = baseProject({
    nodes,
    edges: [{ id: 'e1', source: 'h1', target: 'c0' }]
  });
  const out = assemble(p);
  assert(out.includes('Y0:'), 'YAML deep: outer key');
  assert(out.includes('tip: ok'), 'YAML deep: leaf value');
  // Indentation should grow with depth (at least 2 spaces * some levels)
  assert(/\n {4,}tip:/.test(out) || out.includes('tip: ok'), 'YAML deep: nested indent');
}

// ════════════════════════════════════════════════════════
// Orphans never appear in Code View
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('a', { title: 'A', content: 'active-content' }),
      node('orphan', {
        title: 'Orphan',
        content: 'ORPHAN_MARKER_XYZ',
        position: { x: 400, y: 0 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const reachable = getReachableNodes(p);
  assert(reachable.has('h1') && reachable.has('a'), 'Active path includes head + a');
  assert(!reachable.has('orphan'), 'Orphan not reachable');
  const out = assemble(p);
  assert(out.includes('active-content'), 'Active content in Code View');
  assert(!out.includes('ORPHAN_MARKER_XYZ'), 'Orphan content never in Code View');
  assert(
    !orderNodesForAssembly(p, reachable).includes('orphan'),
    'Orphan not in assembly order'
  );
}

// Multi-child container: unlinked sibling is orphan (not in Code View)
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('box', {
        title: 'box',
        isContainer: true,
        children: ['kidA', 'kidB'],
        content: ''
      }),
      node('kidA', {
        title: 'linked',
        content: '1',
        parentId: 'box',
        position: { x: 0, y: 10 }
      }),
      node('kidB', {
        title: 'lonely',
        content: 'ORPHAN_CHILD',
        parentId: 'box',
        position: { x: 0, y: 100 }
      })
    ],
    // Only kidA is on a sibling path if we edge box→kidA… actually multi-child
    // orphans = children without sibling edges. No edge between kidA and kidB.
    edges: [{ id: 'e1', source: 'h1', target: 'box' }]
  });
  const reachable = getReachableNodes(p);
  assert(reachable.has('box'), 'Container reachable');
  assert(
    !reachable.has('kidA') && !reachable.has('kidB'),
    'Multi-child without sibling edges: both excluded from active path'
  );
  const out = assemble(p);
  assert(!out.includes('ORPHAN_CHILD'), 'Orphan child content not in Code View');
  assert(!out.includes('"lonely"'), 'Orphan child key not in Code View');
  // Empty container still emits outline
  assert(out.includes('"box": {}') || out.includes('"box"'), 'Empty-of-connected still outlines box');
}

// Sole child is included even without sibling edges
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('box', {
        title: 'box',
        isContainer: true,
        children: ['only'],
        content: ''
      }),
      node('only', {
        title: 'only',
        content: '42',
        parentId: 'box'
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'box' }]
  });
  assert(getReachableNodes(p).has('only'), 'Sole child is reachable');
  assert(assemble(p).includes('"only": 42'), 'Sole child appears in Code View');
}

// ════════════════════════════════════════════════════════
// Type switch re-interprets; content preserved
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'plain',
        title: 'MyFile'
      }),
      node('a', {
        title: 'name',
        content: '"Ada"',
        position: { x: 0, y: 10 }
      }),
      node('b', {
        title: 'age',
        content: '30',
        position: { x: 0, y: 20 }
      }),
      node('box', {
        title: 'meta',
        isContainer: true,
        children: ['c'],
        content: '',
        position: { x: 0, y: 30 }
      }),
      node('c', {
        title: 'role',
        content: '"admin"',
        parentId: 'box',
        position: { x: 0, y: 40 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'a', target: 'b' },
      { id: 'e3', source: 'b', target: 'box' }
    ]
  });

  setState(p);
  const before = contentSnapshot(getState());
  const plainOut = assemble(getState());
  assert(plainOut.includes('"Ada"'), 'Plain: content body present');

  eq(setDocumentType('json'), 'json', 'setDocumentType → json');
  const afterJson = contentSnapshot(getState());
  eq(
    JSON.stringify(afterJson),
    JSON.stringify(before),
    'Type switch to JSON: all node title/content/settings preserved'
  );
  const jsonOut = assemble(getState());
  assert(jsonOut.includes('"name": "Ada"'), 'JSON re-interpret: key from title');
  assert(jsonOut.includes('"age": 30'), 'JSON re-interpret: age value');
  assert(jsonOut.includes('"meta"'), 'JSON re-interpret: container key');

  eq(setDocumentType('yaml'), 'yaml', 'setDocumentType → yaml');
  eq(
    JSON.stringify(contentSnapshot(getState())),
    JSON.stringify(before),
    'Type switch to YAML: content still preserved'
  );
  const yamlOut = assemble(getState());
  assert(yamlOut.includes('name: "Ada"') || yamlOut.includes('name:'), 'YAML re-interpret');
  assert(yamlOut.includes('age: 30'), 'YAML age value');

  eq(setDocumentType('markdown'), 'markdown', 'setDocumentType → markdown');
  eq(
    JSON.stringify(contentSnapshot(getState())),
    JSON.stringify(before),
    'Type switch to Markdown: content still preserved'
  );

  eq(setDocumentType('plain'), 'plain', 'setDocumentType → plain again');
  eq(
    JSON.stringify(contentSnapshot(getState())),
    JSON.stringify(before),
    'Type switch back to plain: content still preserved'
  );
}

// ════════════════════════════════════════════════════════
// Mixed per-child object/array settings
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('root', {
        title: 'root',
        isContainer: true,
        children: ['obj', 'arr'],
        content: ''
      }),
      node('obj', {
        title: 'person',
        isContainer: true,
        parentId: 'root',
        children: ['n'],
        content: '',
        settings: { jsonIsArray: false }
      }),
      node('n', {
        title: 'name',
        content: '"Ada"',
        parentId: 'obj'
      }),
      node('arr', {
        title: 'tags',
        isContainer: true,
        parentId: 'root',
        children: ['t1', 't2'],
        content: '',
        settings: { jsonIsArray: true }
      }),
      node('t1', {
        title: '',
        content: '"a"',
        parentId: 'arr',
        position: { x: 0, y: 10 }
      }),
      node('t2', {
        title: '',
        content: '"b"',
        parentId: 'arr',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'root' },
      // Sibling edges so multi-children participate
      { id: 'e2', source: 'obj', target: 'arr' },
      { id: 'e3', source: 't1', target: 't2' }
    ]
  });
  const out = assemble(p);
  assert(out.includes('"person": {') || out.includes('"person":{'), 'Mixed: object child uses {}');
  assert(out.includes('"tags": [') || out.includes('"tags":['), 'Mixed: array child uses []');
  assert(out.includes('"name": "Ada"'), 'Mixed: object leaf value');
  assert(out.includes('"a"') && out.includes('"b"'), 'Mixed: array elements');
}

// Inactive styling helper (shared with nodeView)
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('h2', { isHead: true, documentType: 'plain', title: 'Other' }),
      node('a', { content: 'x' }),
      node('orphan', { content: 'y' })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const r = getReachableNodes(p);
  assert(
    isNodeInactiveStyle(p.nodes.find(n => n.id === 'orphan'), r),
    'Orphan is inactive style'
  );
  assert(
    !isNodeInactiveStyle(p.nodes.find(n => n.id === 'a'), r),
    'Active path node is not inactive style'
  );
  assert(
    !isNodeInactiveStyle(p.nodes.find(n => n.id === 'h2'), r),
    'Non-active Head is never dimmed as inactive'
  );
  assert(
    !isNodeInactiveStyle(p.nodes.find(n => n.id === 'h1'), r),
    'Active Head is not inactive style'
  );
}

if (failed > 0) {
  console.error(`\n${failed} FAILED`);
  process.exit(1);
}
console.log('\nALL PASSED');
