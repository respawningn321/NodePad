/**
 * Verification for ticket 3.9 — YAML sequence dual-path
 * (leaf smart lines ≡ container children).
 * Run: node scripts/verify-assembly-3.9.mjs
 */
import { assemble } from '../src/model/assembler.js';
import {
  translateYaml,
  splitNonEmptyLines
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

// ── helpers ────────────────────────────────────────────
{
  eq(splitNonEmptyLines('a\n\nb\n  \nc').join('|'), 'a|b|c', 'splitNonEmptyLines');
}

// ── 1. Leaf sequence: lines → items ────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'items',
        content: '1\n2\n3',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'items:\n  - 1\n  - 2\n  - 3',
    'Leaf sequence: non-empty lines become items with - markers'
  );
}

// ── 2. Blank lines skipped ─────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'tags',
        content: 'x\n\ny\n  \nz',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'tags:\n  - x\n  - y\n  - z',
    'Leaf sequence: blank lines do not create junk items'
  );
}

// ── 3. Leaf ≡ container isomorphism ────────────────────
{
  const leaf = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'items',
        content: '1\n2\n3',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const container = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'items',
        content: '',
        isContainer: true,
        children: ['c1', 'c2', 'c3'],
        settings: { yamlIsSequence: true },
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
  eq(leafOut, contOut, 'Leaf sequence ≡ container sequence');
  eq(leafOut, 'items:\n  - 1\n  - 2\n  - 3', 'Isomorphic output');
}

// ── 4. Empty leaf / blank-only → [] ────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'empty',
        content: '',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), 'empty: []', 'Empty leaf sequence emits []');

  const p2 = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'blank',
        content: '\n  \n',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p2), 'blank: []', 'Blank-only leaf sequence emits []');
}

// ── 5. Empty container children skip junk ──────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'items',
        content: '',
        isContainer: true,
        children: ['c1', 'c2', 'c3'],
        settings: { yamlIsSequence: true },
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
    'items:\n  - 1\n  - 2',
    'Container sequence skips empty scalar children'
  );
}

// ── 6. Nested sequence indent ──────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('outer', {
        title: 'outer',
        isContainer: true,
        children: ['inner'],
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      }),
      node('inner', {
        title: 'inner',
        content: 'a\nb',
        parentId: 'outer',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'outer' }]
  });
  const out = assemble(p);
  assert(out.includes('- a') || out.includes('-a'), 'nested items present');
  // Nested sequence as list element should keep markers
  assert(out.includes('outer:'), 'outer key');
  eq(
    out,
    'outer:\n  - - a\n    - b',
    'Nested leaf sequence inside sequence container indents correctly'
  );
}

// ── 7. indentSize 4 ────────────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'yaml',
        settings: { indentSize: 4 }
      }),
      node('a', {
        title: 'items',
        content: '1\n2',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'items:\n    - 1\n    - 2',
    'Leaf sequence respects Head indentSize 4'
  );
}

// ── 8. Free-form item text not type-coerced ─────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', {
        title: 'raw',
        content: 'true\nhello',
        settings: { yamlIsSequence: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'raw:\n  - true\n  - hello',
    'No type coercion on free-form items'
  );
}

// ── 9. translateYaml pure ──────────────────────────────
{
  const text = translateYaml(
    [
      {
        id: '1',
        title: 'items',
        content: '9\n8',
        isContainer: false,
        yamlIsSequence: true,
        children: []
      }
    ],
    { indentSize: 2 }
  );
  eq(text, 'items:\n  - 9\n  - 8', 'translateYaml leaf sequence dual-path');
}

// ── 10. Padded child content ≡ leaf ────────────────────
{
  const leaf = translateYaml(
    [
      {
        id: 'a',
        title: 'items',
        content: '1\n2',
        yamlIsSequence: true,
        children: []
      }
    ],
    { indentSize: 2 }
  );
  const cont = translateYaml(
    [
      {
        id: 'a',
        title: 'items',
        content: '',
        isContainer: true,
        yamlIsSequence: true,
        children: [
          { id: 'c1', title: 'x', content: '  1  ', children: [] },
          { id: 'c2', title: 'y', content: '  2  ', children: [] }
        ]
      }
    ],
    { indentSize: 2 }
  );
  eq(leaf, cont, 'Padded child content trims to match leaf lines');
}

// ── 11. Plain / JSON / Markdown smoke ──────────────────
{
  const plain = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('a', { title: 't', content: 'hello', position: { x: 0, y: 10 } })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(plain), 'hello', 'Plain unchanged');

  const json = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'k',
        content: '1',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  assert(assemble(json).includes('"k"'), 'JSON unchanged');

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
  assert(assemble(md).includes('Title') || assemble(md).includes('body'), 'Markdown unchanged');
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
