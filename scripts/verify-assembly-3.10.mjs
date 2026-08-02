/**
 * Verification for ticket 3.10 — YAML mapping dual-path
 * (title=key, content values, multi-line block).
 * Run: node scripts/verify-assembly-3.10.mjs
 */
import { assemble } from '../src/model/assembler.js';
import { translateYaml } from '../src/model/translators/yaml.js';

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

// ── 1. Mapping leaf: title=key, content=value ──────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'name',
        content: 'Ada',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), 'name: Ada', 'Mapping leaf: title is key, content is value');
}

// ── 2. Multi-line value block indent ───────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'note',
        content: 'line one\nline two\nline three',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'note:\n  line one\n  line two\n  line three',
    'Multi-line mapping value gets structural block indent'
  );
}

// ── 3. User separators/commas not corrupted ────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'csv',
        content: 'a, b, c',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), 'csv: a, b, c', 'User commas in value preserved');
}

// ── 4. Container mapping with children ─────────────────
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
    'Container mapping: each child title=key, content=value'
  );
}

// ── 5. Flat leaf entries ≡ container children body ─────
{
  const flat = translateYaml(
    [
      { id: 'n', title: 'name', content: 'Ada', children: [] },
      { id: 'r', title: 'role', content: 'admin', children: [] }
    ],
    { indentSize: 2 }
  );
  const nested = translateYaml(
    [
      {
        id: 'u',
        title: 'user',
        content: '',
        isContainer: true,
        children: [
          { id: 'n', title: 'name', content: 'Ada', children: [] },
          { id: 'r', title: 'role', content: 'admin', children: [] }
        ]
      }
    ],
    { indentSize: 2 }
  );
  eq(flat, 'name: Ada\nrole: admin', 'Flat leaf entries');
  eq(nested, 'user:\n  name: Ada\n  role: admin', 'Container wraps same entries');
  function stripIndent(text) {
    return text
      .split('\n')
      .map(l => l.replace(/^\s+/, ''))
      .join('\n');
  }
  const body = nested.replace(/^user:\n/, '');
  eq(
    stripIndent(body),
    stripIndent(flat),
    'Container children body ≡ flat leaf entries (indent-normalized)'
  );
}

// ── 6. Nested mapping + sequence under mapping ─────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('root', {
        title: 'root',
        isContainer: true,
        children: ['meta', 'tags'],
        position: { x: 0, y: 10 }
      }),
      node('meta', {
        title: 'meta',
        isContainer: true,
        children: ['ver'],
        parentId: 'root',
        position: { x: 0, y: 20 }
      }),
      node('ver', {
        title: 'version',
        content: '1',
        parentId: 'meta',
        position: { x: 0, y: 30 }
      }),
      node('tags', {
        title: 'tags',
        content: 'a\nb',
        parentId: 'root',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 40 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'root' },
      { id: 'e2', source: 'meta', target: 'tags' }
    ]
  });
  eq(
    assemble(p),
    'root:\n  meta:\n    version: 1\n  tags:\n    - a\n    - b',
    'Nested mapping and sequence under mapping keep indent'
  );
}

// ── 7. Free-form not type-coerced ───────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'flag',
        content: 'true',
        position: { x: 0, y: 10 }
      }),
      node('b', {
        title: 'raw',
        content: 'hello',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  });
  eq(assemble(p), 'flag: true\nraw: hello', 'No auto type wrapping');
}

// ── 8. Empty mapping container → {} ────────────────────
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

// ── 9. Junk empty title+content skipped ────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('obj', {
        title: 'obj',
        content: '',
        isContainer: true,
        children: ['keep', 'junk'],
        position: { x: 0, y: 10 }
      }),
      node('keep', {
        title: 'ok',
        content: '1',
        parentId: 'obj',
        position: { x: 0, y: 20 }
      }),
      node('junk', {
        title: '',
        content: '',
        parentId: 'obj',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'obj' },
      { id: 'e2', source: 'keep', target: 'junk' }
    ]
  });
  eq(assemble(p), 'obj:\n  ok: 1', 'Empty title+content child is junk-free');
}

// ── 10. Multi-line free-form preserves user indent ─────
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
  assert(out.includes('keep: me'), 'Free-form line preserved');
  assert(out.includes('already indented'), 'User indent preserved');
  assert(out.startsWith('blob:'), 'Still keyed');
}

// ── 11. Child multi-line values ────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('data', {
        title: 'data',
        isContainer: true,
        children: ['n'],
        position: { x: 0, y: 10 }
      }),
      node('n', {
        title: 'nums',
        content: '1\n2',
        parentId: 'data',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'data' }]
  });
  eq(
    assemble(p),
    'data:\n  nums:\n    1\n    2',
    'Container child multi-line values block-indent'
  );
}

// ── 12. Plain / JSON / Markdown smoke ──────────────────
{
  eq(
    assemble(
      baseProject({
        nodes: [
          node('h1', { isHead: true, documentType: 'plain' }),
          node('a', { title: 't', content: 'hi', position: { x: 0, y: 10 } })
        ],
        edges: [{ id: 'e1', source: 'h1', target: 'a' }]
      })
    ),
    'hi',
    'Plain unchanged'
  );
  assert(
    assemble(
      baseProject({
        nodes: [
          node('h1', { isHead: true, documentType: 'json' }),
          node('a', { title: 'k', content: '1', position: { x: 0, y: 10 } })
        ],
        edges: [{ id: 'e1', source: 'h1', target: 'a' }]
      })
    ).includes('"k"'),
    'JSON unchanged'
  );
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
