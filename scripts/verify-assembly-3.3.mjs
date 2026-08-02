/**
 * Verification for ticket 3.3 — YAML translator + mapping ↔ sequence.
 * Run: node scripts/verify-assembly-3.3.mjs
 */
import {
  assemble,
  buildAssemblyTree,
  getReachableNodes,
  orderNodesForAssembly,
  normalizeDocumentType
} from '../src/model/assembler.js';
import {
  translateYaml,
  formatYamlKey
} from '../src/model/translators/yaml.js';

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

// ── 1. formatYamlKey ───────────────────────────────────
{
  eq(formatYamlKey('name'), 'name', 'plain key');
  eq(formatYamlKey('a:b'), '"a:b"', 'quoted key with colon');
  eq(formatYamlKey(''), '""', 'empty key');
}

// ── 2. Regular nodes → title: value ────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'name',
        content: 'Ada',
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
  eq(assemble(p), 'name: Ada\nage: 30', 'Regular nodes emit key: value');
}

// ── 3. Container mapping + nested children ─────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('user', {
        title: 'user',
        content: '',
        isContainer: true,
        children: ['name', 'role'],
        position: { x: 0, y: 10 }
      }),
      node('name', {
        title: 'name',
        content: 'Ada',
        parentId: 'user',
        position: { x: 0, y: 20 }
      }),
      node('role', {
        title: 'role',
        content: 'admin',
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
    assemble(p),
    'user:\n  name: Ada\n  role: admin',
    'Container mapping nests children with indent'
  );
}

// ── 4. Empty mapping ───────────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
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
  eq(assemble(p), 'meta: {}', 'Empty mapping emits {}');
}

// ── 5. Sequence container ──────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('items', {
        title: 'items',
        content: '',
        isContainer: true,
        children: ['x', 'y'],
        settings: { yamlIsSequence: true },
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
    'items:\n  - 1\n  - 2',
    'Sequence container emits list items'
  );
}

// ── 6. Empty sequence ──────────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('arr', {
        title: 'list',
        content: '',
        isContainer: true,
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'arr' }]
  });
  eq(assemble(p), 'list: []', 'Empty sequence emits []');
}

// ── 7. Free-form content never re-parsed ───────────────
{
  const weird = 'keep: me\n  already indented';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'blob',
        content: weird,
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(out.includes('keep: me'), 'Free-form content preserved');
  assert(out.includes('already indented'), 'User indent preserved in body');
  assert(out.startsWith('blob:'), 'Still wrapped with key');
}

// ── 8. Head excluded; documentType dispatch ────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'yaml',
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
  eq(out, 'ok: 1', 'YAML Head uses YAML translator');
}

// ── 9. Switch documentType to yaml ─────────────────────
{
  eq(normalizeDocumentType('yml'), 'yaml', 'yml → yaml');
  const p = baseProject({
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
  eq(assemble(p), 'v', 'Plain still plain');
  p.nodes[0].documentType = 'yaml';
  eq(assemble(p), 'k: v', 'Switch to yaml uses YAML translator');
}

// ── 10. Nested mapping inside sequence ─────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('items', {
        title: 'items',
        isContainer: true,
        children: ['obj'],
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      }),
      node('obj', {
        title: 'obj',
        isContainer: true,
        children: ['n', 'r'],
        parentId: 'items',
        position: { x: 0, y: 20 }
      }),
      node('n', {
        title: 'name',
        content: 'Ada',
        parentId: 'obj',
        position: { x: 0, y: 30 }
      }),
      node('r', {
        title: 'role',
        content: 'admin',
        parentId: 'obj',
        position: { x: 0, y: 40 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'items' },
      { id: 'e2', source: 'n', target: 'r' }
    ]
  });
  eq(
    assemble(p),
    'items:\n  - name: Ada\n    role: admin',
    'Sequence of mapping objects'
  );
}

// ── 11. indentSize 4 ───────────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'yaml',
        settings: { indentSize: 4 }
      }),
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
  eq(assemble(p), 'c:\n    k: 1', 'YAML respects Head indentSize 4');
}

// ── 12. translateYaml pure ─────────────────────────────
{
  const text = translateYaml(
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
  eq(text, 'a: 1', 'translateYaml standalone');
}

// ── 13. buildAssemblyTree carries yamlIsSequence ───────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('c', {
        title: 'c',
        isContainer: true,
        settings: { yamlIsSequence: true },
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
  eq(tree[0].yamlIsSequence, true, 'tree carries yamlIsSequence');
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
