/**
 * Verification for ticket 3.8 — JSON object dual-path
 * (title=key, content values, smart commas).
 * Run: node scripts/verify-assembly-3.8.mjs
 */
import { assemble } from '../src/model/assembler.js';
import {
  translateJson,
  applySmartCommasToLines,
  joinSmartCommaParts
} from '../src/model/translators/json.js';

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

// ── helpers ────────────────────────────────────────────
{
  eq(
    applySmartCommasToLines('1\n2\n3'),
    '1,\n2,\n3',
    'applySmartCommasToLines inserts between lines'
  );
  eq(
    applySmartCommasToLines('1,\n2,\n3'),
    '1,\n2,\n3',
    'applySmartCommasToLines does not double commas'
  );
  eq(
    applySmartCommasToLines('"a, b"\nc'),
    '"a, b",\nc',
    'applySmartCommasToLines keeps commas inside a line'
  );
  eq(
    applySmartCommasToLines('only'),
    'only',
    'applySmartCommasToLines single line unchanged'
  );
  eq(
    applySmartCommasToLines('1\n\n2'),
    '1,\n\n2',
    'applySmartCommasToLines preserves blank lines'
  );
}

// ── 1. Object leaf: title=key, content=value ───────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'name',
        content: '"Ada"',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "name": "Ada"\n}',
    'Object leaf: title is key, content is value'
  );
}

// ── 2. Multi-line value gets smart commas (pretty) ─────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'coords',
        content: '10\n20\n30',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "coords": 10,\n  20,\n  30\n}',
    'Object leaf: newlines get smart commas + pretty continuation indent'
  );
}

// ── 3. User-typed commas not doubled ───────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'vals',
        content: '1,\n2,\n3',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "vals": 1,\n  2,\n  3\n}',
    'Object leaf: user trailing commas not doubled; continuation indented'
  );
}

// ── 4. Compact folds multi-line value ──────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        settings: { jsonLayout: 'compact' }
      }),
      node('a', {
        title: 'vals',
        content: '1\n2\n3',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "vals": 1, 2, 3\n}',
    'Compact: multi-line value folded with smart commas'
  );
}

// ── 4b. Compact → pretty holds continuation indent (like arrays) ──
{
  const nodes = [
    node('h1', {
      isHead: true,
      documentType: 'json',
      settings: { jsonLayout: 'pretty', indentSize: 2 }
    }),
    node('a', {
      title: 'vals',
      content: '1\n2\n3',
      position: { x: 0, y: 10 }
    })
  ];
  const edges = [{ id: 'e1', source: 'h1', target: 'a' }];
  const prettyObj = assemble(baseProject({ nodes, edges }));
  eq(
    prettyObj,
    '{\n  "vals": 1,\n  2,\n  3\n}',
    'Pretty object multi-line value indents continuation lines'
  );
  // Same content as array mode for comparison of structural pad depth
  nodes[1].settings = { jsonIsArray: true };
  const prettyArr = assemble(baseProject({ nodes, edges }));
  eq(
    prettyArr,
    '{\n  "vals": [\n    1,\n    2,\n    3\n  ]\n}',
    'Pretty array multi-line elements still indented inside brackets'
  );
  // Continuation lines of object values share the key’s depth pad (2 spaces)
  assert(
    prettyObj.includes('\n  2,\n  3\n'),
    'Object continuation lines use key-depth pad (compact→pretty holds indent)'
  );
}

// ── 5. Container object with children (title=key) ──────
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
    edges: [
      { id: 'e1', source: 'h1', target: 'user' },
      { id: 'e2', source: 'name', target: 'role' }
    ]
  });
  eq(
    assemble(p),
    '{\n  "user": {\n    "name": "Ada",\n    "role": "admin"\n  }\n}',
    'Container object: each child title=key, content=value'
  );
}

// ── 6. Leaf entries chained ≡ container children body ──
{
  // Flat roots (leaf entries chained) assemble to a document object
  const flat = translateJson(
    [
      {
        id: 'n',
        title: 'name',
        content: '"Ada"',
        isContainer: false,
        children: []
      },
      {
        id: 'r',
        title: 'role',
        content: '"admin"',
        isContainer: false,
        children: []
      }
    ],
    { indentSize: 2, layout: 'pretty' }
  );

  // Same entries as children of a container — body of that object should
  // match the flat document (isomorphic content).
  const nested = translateJson(
    [
      {
        id: 'u',
        title: 'user',
        content: '',
        isContainer: true,
        children: [
          {
            id: 'n',
            title: 'name',
            content: '"Ada"',
            isContainer: false,
            children: []
          },
          {
            id: 'r',
            title: 'role',
            content: '"admin"',
            isContainer: false,
            children: []
          }
        ]
      }
    ],
    { indentSize: 2, layout: 'pretty' }
  );

  eq(
    flat,
    '{\n  "name": "Ada",\n  "role": "admin"\n}',
    'Flat leaf entries form object document'
  );
  eq(
    nested,
    '{\n  "user": {\n    "name": "Ada",\n    "role": "admin"\n  }\n}',
    'Container wraps same entries'
  );
  // Same entry lines (title=key content=value); depth differs only by nesting.
  // Normalize leading indent so container body ≡ flat leaf document.
  function stripIndent(text) {
    return text
      .split('\n')
      .map((l) => l.replace(/^\s+/, ''))
      .join('\n');
  }
  const inner = nested
    .replace(/^\{\n  "user": /, '')
    .replace(/\n\}$/, '');
  eq(
    stripIndent(inner),
    stripIndent(flat),
    'Container children body ≡ flat leaf entries (pretty, indent-normalized)'
  );
}

// ── 7. Same isomorphism under compact ──────────────────
{
  const flat = translateJson(
    [
      {
        id: 'n',
        title: 'name',
        content: '"Ada"',
        isContainer: false,
        children: []
      },
      {
        id: 'r',
        title: 'role',
        content: '"admin"',
        isContainer: false,
        children: []
      }
    ],
    { indentSize: 2, layout: 'compact' }
  );
  const nested = translateJson(
    [
      {
        id: 'u',
        title: 'user',
        content: '',
        isContainer: true,
        children: [
          {
            id: 'n',
            title: 'name',
            content: '"Ada"',
            isContainer: false,
            children: []
          },
          {
            id: 'r',
            title: 'role',
            content: '"admin"',
            isContainer: false,
            children: []
          }
        ]
      }
    ],
    { indentSize: 2, layout: 'compact' }
  );
  eq(
    flat,
    '{\n  "name": "Ada",\n  "role": "admin"\n}',
    'Compact: sibling leaf entries still one per line at root'
  );
  eq(
    nested,
    '{\n  "user": { "name": "Ada", "role": "admin" }\n}',
    'Compact: object container folds to one line'
  );
  // Inner compact object is single-line; flat is multi-line root.
  // Isomorphism of *entries*: same keys/values when folded.
  assert(
    nested.includes('"name": "Ada"') && nested.includes('"role": "admin"'),
    'Compact nested has same key-values as flat'
  );
  assert(
    flat.includes('"name": "Ada"') && flat.includes('"role": "admin"'),
    'Compact flat has same key-values'
  );
}

// ── 8. Child multi-line values also get smart commas ───
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('user', {
        title: 'data',
        content: '',
        isContainer: true,
        children: ['v'],
        position: { x: 0, y: 10 }
      }),
      node('v', {
        title: 'nums',
        content: '1\n2',
        parentId: 'user',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'user' }]
  });
  eq(
    assemble(p),
    '{\n  "data": {\n    "nums": 1,\n    2\n  }\n}',
    'Container child multi-line values get smart commas + nested indent'
  );
}

// ── 9. Free-form not type-coerced ───────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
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
  const out = assemble(p);
  assert(out.includes('true'), 'true left bare');
  assert(out.includes('hello'), 'hello left bare');
  assert(!out.includes('"true"'), 'no auto-quote true');
  assert(!out.includes('"hello"'), 'no auto-quote hello');
}

// ── 10. Empty object container → {} ────────────────────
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
  eq(assemble(p), '{\n  "meta": {}\n}', 'Empty object container emits {}');
}

// ── 11. Empty / junk children skipped ──────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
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
  eq(
    assemble(p),
    '{\n  "obj": {\n    "ok": 1\n  }\n}',
    'Empty title+content child does not create junk entries'
  );
}

// ── 12. Single-line free-form preserved exactly ────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'blob',
        content: '  { "pre": true }  ',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "blob":   { "pre": true }  \n}',
    'Single-line free-form value preserved (no trim/rewrite)'
  );
}

// ── 13. joinSmartCommaParts still works for compact ────
{
  eq(
    joinSmartCommaParts(['a', 'b'], ', '),
    'a, b',
    'joinSmartCommaParts available for compact object values'
  );
}

// ── 14. Plain / YAML / Markdown smoke ──────────────────
{
  const plain = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('a', {
        title: 't',
        content: 'hello',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(plain), 'hello', 'Plain unchanged');

  const yaml = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'k',
        content: 'v',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  assert(assemble(yaml).includes('k:'), 'YAML unchanged');

  const md = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'Title',
        content: 'body',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  md.nodes[1].titleType = 'h1';
  md.nodes[1].contentType = 'paragraph';
  const mdOut = assemble(md);
  assert(mdOut.includes('# Title') || mdOut.includes('body'), 'Markdown unchanged');
}

// ── 15. Padded child content ≡ leaf trimmed line ───────
{
  const leaf = translateJson(
    [
      {
        id: 'a',
        title: 'items',
        content: '1\n2',
        isContainer: false,
        jsonIsArray: true,
        children: []
      }
    ],
    { indentSize: 2, layout: 'pretty' }
  );
  const container = translateJson(
    [
      {
        id: 'a',
        title: 'items',
        content: '',
        isContainer: true,
        jsonIsArray: true,
        children: [
          {
            id: 'c1',
            title: 'x',
            content: '  1  ',
            isContainer: false,
            children: []
          },
          {
            id: 'c2',
            title: 'y',
            content: '  2  ',
            isContainer: false,
            children: []
          }
        ]
      }
    ],
    { indentSize: 2, layout: 'pretty' }
  );
  eq(
    leaf,
    container,
    'Array dual-path: padded child content trims to match leaf lines'
  );
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
