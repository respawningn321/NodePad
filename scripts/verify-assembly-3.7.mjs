/**
 * Verification for ticket 3.7 — JSON array dual-path
 * (leaf smart lines ≡ container children).
 * Run: node scripts/verify-assembly-3.7.mjs
 */
import { assemble } from '../src/model/assembler.js';
import {
  translateJson,
  splitNonEmptyLines,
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
    splitNonEmptyLines('1\n\n2\n  \n3\n').join('|'),
    '1|2|3',
    'splitNonEmptyLines drops blanks'
  );
  eq(
    joinSmartCommaParts(['1', '2', '3'], ', '),
    '1, 2, 3',
    'joinSmartCommaParts inserts commas'
  );
  eq(
    joinSmartCommaParts(['1,', '2,', '3'], ', '),
    '1, 2, 3',
    'joinSmartCommaParts does not double trailing commas'
  );
  eq(
    joinSmartCommaParts(['"a, b"', 'c'], ', '),
    '"a, b", c',
    'joinSmartCommaParts preserves commas inside a part'
  );
}

// ── 1. Leaf array: lines → elements (pretty) ───────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'items',
        content: '1\n2\n3',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "items": [\n    1,\n    2,\n    3\n  ]\n}',
    'Leaf array: non-empty lines become elements with commas/brackets'
  );
}

// ── 2. Leaf array: empty lines skipped ─────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'tags',
        content: '"x"\n\n"y"\n  \n"z"',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "tags": [\n    "x",\n    "y",\n    "z"\n  ]\n}',
    'Leaf array: blank lines do not create junk elements'
  );
}

// ── 3. User-supplied trailing commas not doubled ───────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'nums',
        content: '1,\n2,\n3',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "nums": [\n    1,\n    2,\n    3\n  ]\n}',
    'Leaf array: user trailing commas are not doubled'
  );
}

// ── 4. Commas inside a line preserved ──────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'mixed',
        content: '"hello, world"\n42',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "mixed": [\n    "hello, world",\n    42\n  ]\n}',
    'Leaf array: commas inside a line stay intact'
  );
}

// ── 5. Leaf ≡ container isomorphism (pretty) ───────────
{
  const leaf = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'items',
        content: '1\n2\n3',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });

  const container = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'items',
        content: '',
        isContainer: true,
        children: ['c1', 'c2', 'c3'],
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      }),
      node('c1', {
        title: 'ignored',
        content: '1',
        parentId: 'a',
        position: { x: 0, y: 20 }
      }),
      node('c2', {
        title: 'ignored',
        content: '2',
        parentId: 'a',
        position: { x: 0, y: 30 }
      }),
      node('c3', {
        title: 'ignored',
        content: '3',
        parentId: 'a',
        position: { x: 0, y: 40 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'c1', target: 'c2' },
      { id: 'e3', source: 'c2', target: 'c3' }
    ]
  });

  const leafOut = assemble(leaf);
  const contOut = assemble(container);
  eq(leafOut, contOut, 'Leaf array ≡ container array (pretty isomorphism)');
  eq(
    leafOut,
    '{\n  "items": [\n    1,\n    2,\n    3\n  ]\n}',
    'Isomorphic pretty output is multi-line elements'
  );
}

// ── 6. Leaf ≡ container (compact) ──────────────────────
{
  const leaf = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        settings: { jsonLayout: 'compact' }
      }),
      node('a', {
        title: 'items',
        content: '1\n2',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });

  const container = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        settings: { jsonLayout: 'compact' }
      }),
      node('a', {
        title: 'items',
        content: '',
        isContainer: true,
        children: ['c1', 'c2'],
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      }),
      node('c1', {
        title: 'x',
        content: '1',
        parentId: 'a',
        position: { x: 0, y: 20 }
      }),
      node('c2', {
        title: 'y',
        content: '2',
        parentId: 'a',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'c1', target: 'c2' }
    ]
  });

  const leafOut = assemble(leaf);
  const contOut = assemble(container);
  eq(leafOut, contOut, 'Leaf array ≡ container array (compact isomorphism)');
  eq(
    leafOut,
    '{\n  "items": [ 1, 2 ]\n}',
    'Compact: array node is one line'
  );
}

// ── 7. Empty leaf array → [] ───────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'empty',
        content: '',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), '{\n  "empty": []\n}', 'Empty leaf array emits []');
}

// ── 8. Empty / blank-only content → [] ─────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'blank',
        content: '\n  \n\n',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), '{\n  "blank": []\n}', 'Blank-only leaf array emits []');
}

// ── 9. Empty container array → [] ──────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'list',
        content: '',
        isContainer: true,
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), '{\n  "list": []\n}', 'Empty container array emits []');
}

// ── 10. Container skips empty-content scalar children ──
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'items',
        content: '',
        isContainer: true,
        children: ['c1', 'c2', 'c3'],
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      }),
      node('c1', {
        title: 'a',
        content: '1',
        parentId: 'a',
        position: { x: 0, y: 20 }
      }),
      node('c2', {
        title: 'empty',
        content: '',
        parentId: 'a',
        position: { x: 0, y: 30 }
      }),
      node('c3', {
        title: 'b',
        content: '2',
        parentId: 'a',
        position: { x: 0, y: 40 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'c1', target: 'c2' },
      { id: 'e3', source: 'c2', target: 'c3' }
    ]
  });
  eq(
    assemble(p),
    '{\n  "items": [\n    1,\n    2\n  ]\n}',
    'Container array: empty scalar children produce no junk elements'
  );
}

// ── 11. Free-form element text not type-coerced ────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'raw',
        content: 'true\nnull\nhello',
        settings: { jsonIsArray: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(out.includes('true'), 'literal true left as typed by user');
  assert(out.includes('null'), 'literal null left as typed by user');
  assert(out.includes('hello'), 'bare hello not auto-quoted');
  assert(!out.includes('"true"'), 'true not quote-wrapped by assembler');
  assert(!out.includes('"hello"'), 'hello not quote-wrapped by assembler');
  eq(
    out,
    '{\n  "raw": [\n    true,\n    null,\n    hello\n  ]\n}',
    'No type coercion or quote injection on free-form elements'
  );
}

// ── 12. Single-element leaf still works ────────────────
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
    'Single-line leaf array: one element'
  );
}

// ── 13. translateJson pure helper path ─────────────────
{
  const text = translateJson(
    [
      {
        id: '1',
        title: 'items',
        content: '9\n8',
        isContainer: false,
        jsonIsArray: true,
        children: []
      }
    ],
    { indentSize: 2, layout: 'pretty' }
  );
  eq(
    text,
    '{\n  "items": [\n    9,\n    8\n  ]\n}',
    'translateJson leaf array dual-path'
  );
}

// ── 14. Plain / YAML / Markdown unchanged (smoke) ──────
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
  eq(assemble(plain), 'hello', 'Plain assembly unchanged');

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
  const yOut = assemble(yaml);
  assert(yOut.includes('k:'), 'YAML still emits key');
  assert(yOut.includes('v'), 'YAML still emits value');

  const md = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'Title',
        content: 'body',
        position: { x: 0, y: 10 },
        extra: { titleType: 'h1', contentType: 'paragraph' }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  // node() spreads opts.extra last — set markdown fields explicitly
  md.nodes[1].titleType = 'h1';
  md.nodes[1].contentType = 'paragraph';
  const mdOut = assemble(md);
  assert(mdOut.includes('# Title') || mdOut.includes('body'), 'Markdown still assembles');
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
