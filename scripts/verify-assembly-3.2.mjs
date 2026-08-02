/**
 * Verification for ticket 3.2 — JSON translator + {} ↔ [] quick action.
 * Run: node scripts/verify-assembly-3.2.mjs
 */
import {
  assemble,
  buildAssemblyTree,
  getReachableNodes,
  orderNodesForAssembly,
  normalizeDocumentType
} from '../src/model/assembler.js';
import {
  translateJson,
  jsonKey,
  normalizeJsonLayout
} from '../src/model/translators/json.js';
import { resolveHeadAssemblySettings } from '../src/model/assembler.js';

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
    ...opts.extra
  };
}

// ── 1. jsonKey escapes ─────────────────────────────────
{
  eq(jsonKey('name'), '"name"', 'jsonKey simple');
  eq(jsonKey('a"b'), '"a\\"b"', 'jsonKey escapes quotes');
  eq(jsonKey(''), '""', 'jsonKey empty');
}

// ── 2. Regular nodes → key: value ──────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'name',
        content: '"Ada"',
        position: { x: 0, y: 10 }
      }),
      node('b', {
        title: 'age',
        content: '30',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  });
  eq(
    assemble(p),
    '{\n  "name": "Ada",\n  "age": 30\n}',
    'Regular nodes emit key-value with braces/commas/indent'
  );
}

// ── 3. Container object + nested children ──────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('user', {
        title: 'user',
        content: '',
        isContainer: true,
        children: ['name', 'role'],
        position: { x: 0, y: 10 }
      }),
      node('name', {
        title: 'name',
        content: '"Ada"',
        parentId: 'user',
        position: { x: 0, y: 20 }
      }),
      node('role', {
        title: 'role',
        content: '"admin"',
        parentId: 'user',
        position: { x: 0, y: 30 }
      })
    ],
    // Multi-child containers need sibling edges for reachability (orphan rule)
    edges: [
      { id: 'e1', source: 'h1', target: 'user' },
      { id: 'e2', source: 'name', target: 'role' }
    ]
  });
  eq(
    assemble(p),
    '{\n  "user": {\n    "name": "Ada",\n    "role": "admin"\n  }\n}',
    'Container emits object with nested key-values'
  );
}

// ── 4. Empty container → {} ────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('empty', {
        title: 'meta',
        content: '',
        isContainer: true,
        children: [],
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'empty' }]
  });
  eq(assemble(p), '{\n  "meta": {}\n}', 'Empty container emits {}');
}

// ── 5. jsonIsArray on container → [] ───────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('items', {
        title: 'items',
        content: '',
        isContainer: true,
        children: ['x', 'y'],
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      }),
      node('x', {
        title: 'ignored',
        content: '1',
        parentId: 'items',
        position: { x: 0, y: 20 }
      }),
      node('y', {
        title: 'also',
        content: '2',
        parentId: 'items',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'items' },
      { id: 'e2', source: 'x', target: 'y' }
    ]
  });
  eq(
    assemble(p),
    '{\n  "items": [\n    1,\n    2\n  ]\n}',
    'Array container wraps children as elements'
  );
}

// ── 6. Empty array container ───────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('arr', {
        title: 'list',
        content: '',
        isContainer: true,
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'arr' }]
  });
  eq(assemble(p), '{\n  "list": []\n}', 'Empty array container emits []');
}

// ── 7. Free-form content never re-parsed ───────────────
{
  // Multi-line values may get smart commas between lines (ticket 3.8);
  // pieces themselves must not be type-coerced or AST-rewritten.
  const line1 = '{ "pre": true }';
  const line2 = '// keep me';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'blob',
        content: `${line1}\n${line2}`,
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(out.includes(line1), 'Free-form line 1 appears unaltered');
  assert(out.includes(line2), 'Free-form line 2 appears unaltered');
  assert(out.includes('"blob":'), 'Still wrapped with key');
  // Single-line free-form must be byte-for-byte (no rewrite)
  const p2 = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'one',
        content: '{ "pre": true } // keep',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  assert(
    assemble(p2).includes('{ "pre": true } // keep'),
    'Single-line free-form is byte-for-byte unaltered'
  );
}

// ── 8. Head excluded; documentType dispatch ────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        content: 'HEAD_SHOULD_NOT',
        title: 'Config'
      }),
      node('a', {
        title: 'ok',
        content: '1',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(!out.includes('HEAD_SHOULD_NOT'), 'Head content excluded');
  assert(!out.includes('Config'), 'Head title not as content key');
  eq(out, '{\n  "ok": 1\n}', 'JSON Head uses JSON translator');
}

// ── 9. Switching documentType uses translator ──────────
{
  eq(normalizeDocumentType('json'), 'json', 'normalize json');
  const plainHead = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('a', {
        title: 'k',
        content: 'v',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(plainHead), 'v', 'Plain still uses plain translator');

  plainHead.nodes[0].documentType = 'json';
  eq(
    assemble(plainHead),
    '{\n  "k": v\n}',
    'Switching Head documentType to json uses JSON translator'
  );
}

// ── 10. Regular node jsonIsArray ───────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'tags',
        content: '"x"',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "tags": [\n    "x"\n  ]\n}',
    'Regular node with jsonIsArray wraps value in []'
  );
}

// ── 11. buildAssemblyTree nesting ──────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('c', {
        title: 'c',
        isContainer: true,
        children: ['k'],
        position: { x: 0, y: 10 }
      }),
      node('k', {
        title: 'k',
        content: '1',
        parentId: 'c',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  const order = orderNodesForAssembly(p, getReachableNodes(p));
  const tree = buildAssemblyTree(p, order);
  eq(tree.length, 1, 'one root');
  eq(tree[0].title, 'c', 'root is container');
  eq(tree[0].children.length, 1, 'one child');
  eq(tree[0].children[0].title, 'k', 'child title');
}

// ── 12. translateJson pure ─────────────────────────────
{
  const text = translateJson(
    [
      {
        id: '1',
        title: 'a',
        content: '1',
        isContainer: false,
        children: []
      }
    ],
    { indentSize: 2 }
  );
  eq(text, '{\n  "a": 1\n}', 'translateJson standalone');
}

// ── 13. Nested container + array mix ───────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('root', {
        title: 'data',
        isContainer: true,
        children: ['arr'],
        position: { x: 0, y: 10 }
      }),
      node('arr', {
        title: 'nums',
        isContainer: true,
        children: ['n1'],
        parentId: 'root',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 20 }
      }),
      node('n1', {
        title: 'x',
        content: '9',
        parentId: 'arr',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'root' }]
  });
  eq(
    assemble(p),
    '{\n  "data": {\n    "nums": [\n      9\n    ]\n  }\n}',
    'Nested object containing array'
  );
}

// ── 14. indentSize from Head ───────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        settings: { indentSize: 4 }
      }),
      node('a', {
        title: 'k',
        content: '1',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), '{\n    "k": 1\n}', 'JSON respects Head indentSize 4');
}

// ── 15. Head jsonLayout compact vs pretty ──────────────
{
  eq(normalizeJsonLayout('compact'), 'compact', 'normalize compact');
  eq(normalizeJsonLayout('pretty'), 'pretty', 'normalize pretty');
  eq(normalizeJsonLayout(undefined), 'pretty', 'normalize default pretty');

  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        settings: { jsonLayout: 'compact' }
      }),
      node('user', {
        title: 'user',
        isContainer: true,
        children: ['name', 'role'],
        position: { x: 0, y: 10 }
      }),
      node('name', {
        title: 'name',
        content: '"Ada"',
        parentId: 'user',
        position: { x: 0, y: 20 }
      }),
      node('role', {
        title: 'role',
        content: '"admin"',
        parentId: 'user',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'user' },
      { id: 'e2', source: 'name', target: 'role' }
    ]
  });
  eq(
    resolveHeadAssemblySettings(p).jsonLayout,
    'compact',
    'Head settings jsonLayout compact'
  );
  eq(
    assemble(p),
    '{\n  "user": { "name": "Ada", "role": "admin" }\n}',
    'Compact: one line per root node; object value single-line'
  );

  // Pretty remains multi-line per structural node
  p.nodes[0].settings.jsonLayout = 'pretty';
  eq(
    assemble(p),
    '{\n  "user": {\n    "name": "Ada",\n    "role": "admin"\n  }\n}',
    'Pretty: multi-line objects'
  );
}

// ── 16. Compact nested array ───────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        settings: { jsonLayout: 'compact' }
      }),
      node('items', {
        title: 'items',
        isContainer: true,
        children: ['x', 'y'],
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      }),
      node('x', {
        title: 'a',
        content: '1',
        parentId: 'items',
        position: { x: 0, y: 20 }
      }),
      node('y', {
        title: 'b',
        content: '2',
        parentId: 'items',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'items' },
      { id: 'e2', source: 'x', target: 'y' }
    ]
  });
  eq(
    assemble(p),
    '{\n  "items": [ 1, 2 ]\n}',
    'Compact: array node is one line'
  );
}

// ── 17. Compact: sibling nodes each on own line ────────
{
  const text = translateJson(
    [
      {
        id: '1',
        title: 'a',
        content: '1',
        isContainer: false,
        children: []
      },
      {
        id: '2',
        title: 'b',
        content: '2',
        isContainer: false,
        children: []
      },
      {
        id: '3',
        title: 'items',
        content: '',
        isContainer: true,
        jsonIsArray: true,
        children: [
          {
            id: '4',
            title: 'x',
            content: '9',
            isContainer: false,
            children: []
          }
        ]
      }
    ],
    { indentSize: 2, layout: 'compact' }
  );
  eq(
    text,
    '{\n  "a": 1,\n  "b": 2,\n  "items": [ 9 ]\n}',
    'Compact: every sibling node on its own line; array still one line'
  );
}

// ── 18. Pretty: array expands multi-line ───────────────
{
  const text = translateJson(
    [
      {
        id: '3',
        title: 'items',
        content: '',
        isContainer: true,
        jsonIsArray: true,
        children: [
          {
            id: '4',
            title: 'x',
            content: '1',
            isContainer: false,
            children: []
          },
          {
            id: '5',
            title: 'y',
            content: '2',
            isContainer: false,
            children: []
          }
        ]
      }
    ],
    { indentSize: 2, layout: 'pretty' }
  );
  eq(
    text,
    '{\n  "items": [\n    1,\n    2\n  ]\n}',
    'Pretty: array node multi-line with one element per line'
  );
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
