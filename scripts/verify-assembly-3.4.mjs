/**
 * Verification for ticket 3.4 — Markdown translator + heading/list/blockquote.
 * Run: node scripts/verify-assembly-3.4.mjs
 */
import {
  assemble,
  buildAssemblyTree,
  getReachableNodes,
  orderNodesForAssembly,
  normalizeDocumentType
} from '../src/model/assembler.js';
import {
  translateMarkdown,
  normalizeMdHeadingLevel,
  normalizeMdListType
} from '../src/model/translators/markdown.js';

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

// ── 1. helpers ─────────────────────────────────────────
{
  eq(normalizeMdHeadingLevel(3), 3, 'heading level 3');
  eq(normalizeMdHeadingLevel(0), 1, 'heading level clamps low → 1');
  eq(normalizeMdHeadingLevel(9), 6, 'heading level clamps high → 6');
  eq(normalizeMdHeadingLevel(undefined), null, 'unset heading → null');
  eq(normalizeMdListType('ul'), 'ul', 'list type ul');
  eq(normalizeMdListType('ordered'), 'ol', 'list type ordered → ol');
  eq(normalizeMdListType(''), null, 'empty list type → null');
}

// ── 2. Regular nodes → content as-is ───────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'ignored-title',
        content: 'Hello world',
        position: { x: 0, y: 10 }
      }),
      node('b', {
        title: 'also-ignored',
        content: 'Second para',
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
    'Hello world\n\nSecond para',
    'Regular nodes emit content as-is (title ignored)'
  );
}

// ── 3. Container title → heading; children nest ────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('sec', {
        title: 'Intro',
        content: 'Lead paragraph',
        isContainer: true,
        children: ['body'],
        settings: { mdHeadingLevel: 1 },
        position: { x: 0, y: 10 }
      }),
      node('body', {
        title: 'note',
        content: 'Nested body',
        parentId: 'sec',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'sec' }]
  });
  eq(
    assemble(p),
    '# Intro\nLead paragraph\nNested body',
    'Container heading + content + nested regular child'
  );
}

// ── 4. Nested heading levels ───────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('outer', {
        title: 'Chapter',
        isContainer: true,
        children: ['inner'],
        settings: { mdHeadingLevel: 1 },
        position: { x: 0, y: 10 }
      }),
      node('inner', {
        title: 'Section',
        isContainer: true,
        children: [],
        parentId: 'outer',
        settings: { mdHeadingLevel: 2 },
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'outer' }]
  });
  eq(
    assemble(p),
    '# Chapter\n## Section',
    'Nested containers emit nested heading levels'
  );
}

// ── 5. Empty container still emits heading ─────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('empty', {
        title: 'Outline',
        content: '',
        isContainer: true,
        children: [],
        settings: { mdHeadingLevel: 2 },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'empty' }]
  });
  eq(assemble(p), '## Outline', 'Empty container emits heading for outline');
}

// ── 6. Unordered list container ────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('list', {
        title: 'Item A',
        content: '',
        isContainer: true,
        children: ['kid'],
        settings: { mdListType: 'ul' },
        position: { x: 0, y: 10 }
      }),
      node('kid', {
        content: 'detail',
        parentId: 'list',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'list' }]
  });
  eq(
    assemble(p),
    '- Item A\n  detail',
    'Unordered list item with nested content indented'
  );
}

// ── 7. Ordered list + siblings ─────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'First',
        isContainer: true,
        settings: { mdListType: 'ol' },
        position: { x: 0, y: 10 }
      }),
      node('b', {
        title: 'Second',
        isContainer: true,
        settings: { mdListType: 'ol' },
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
    '1. First\n2. Second',
    'Ordered list siblings number sequentially'
  );
}

// ── 8. Nested list under list ──────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('outer', {
        title: 'Parent',
        isContainer: true,
        children: ['inner'],
        settings: { mdListType: 'ul' },
        position: { x: 0, y: 10 }
      }),
      node('inner', {
        title: 'Child',
        isContainer: true,
        parentId: 'outer',
        settings: { mdListType: 'ul' },
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'outer' }]
  });
  eq(
    assemble(p),
    '- Parent\n  - Child',
    'Nested unordered lists indent correctly'
  );
}

// ── 9. Blockquote ──────────────────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('q', {
        title: 'Quote',
        content: 'wise words',
        isContainer: true,
        settings: { mdHeadingLevel: 2, mdBlockquote: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'q' }]
  });
  eq(
    assemble(p),
    '> ## Quote\n> wise words',
    'Blockquote prefixes heading + content lines'
  );
}

// ── 10. Regular node blockquote ────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        content: 'line1\nline2',
        settings: { mdBlockquote: true },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '> line1\n> line2',
    'Regular node blockquote leaves free-form body lines intact'
  );
}

// ── 11. Free-form content never rewritten ──────────────
{
  const weird = 'already **bold**\n  - fake list\n# not a heading from user';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'Sec',
        content: weird,
        isContainer: true,
        settings: { mdHeadingLevel: 1 },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(out.includes('already **bold**'), 'Free-form markdown preserved');
  assert(out.includes('  - fake list'), 'User indent preserved');
  assert(out.includes('# not a heading from user'), 'User heading-like text left alone');
  assert(out.startsWith('# Sec\n'), 'Graph adds structural heading around content');
}

// ── 12. Head excluded; documentType dispatch ───────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'markdown',
        content: 'HEAD_SHOULD_NOT',
        title: 'Config'
      }),
      node('a', {
        content: 'body only',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(!out.includes('HEAD_SHOULD_NOT'), 'Head content excluded');
  eq(out, 'body only', 'Markdown Head uses Markdown translator');
}

// ── 13. Switch documentType to markdown ────────────────
{
  eq(normalizeDocumentType('md'), 'markdown', 'md → markdown');
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('c', {
        title: 'T',
        content: 'c',
        isContainer: true,
        settings: { mdHeadingLevel: 1 },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  // Plain ignores structure title as key
  assert(assemble(p).includes('c'), 'Plain still plain');
  p.nodes[0].documentType = 'markdown';
  eq(assemble(p), '# T\nc', 'Switch to markdown uses Markdown translator');
}

// ── 14. Default heading level from depth when unset ────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('outer', {
        title: 'Outer',
        isContainer: true,
        children: ['inner'],
        position: { x: 0, y: 10 }
      }),
      node('inner', {
        title: 'Inner',
        isContainer: true,
        parentId: 'outer',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'outer' }]
  });
  eq(
    assemble(p),
    '# Outer\n## Inner',
    'Unset heading level defaults by nest depth (1, 2, …)'
  );
}

// ── 15. translateMarkdown pure ─────────────────────────
{
  const text = translateMarkdown(
    [
      {
        id: '1',
        title: 'Hi',
        content: 'there',
        isContainer: true,
        mdHeadingLevel: 1,
        children: []
      }
    ],
    { indentSize: 2 }
  );
  eq(text, '# Hi\nthere', 'translateMarkdown standalone');
}

// ── 16. buildAssemblyTree carries md settings ──────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('c', {
        title: 'c',
        isContainer: true,
        settings: {
          mdHeadingLevel: 3,
          mdListType: 'ul',
          mdBlockquote: true
        },
        children: [],
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  const order = orderNodesForAssembly(p, getReachableNodes(p));
  const tree = buildAssemblyTree(p, order);
  eq(tree[0].mdHeadingLevel, 3, 'tree carries mdHeadingLevel');
  eq(tree[0].mdListType, 'ul', 'tree carries mdListType');
  eq(tree[0].mdBlockquote, true, 'tree carries mdBlockquote');
}

// ── 17. List mode wins over heading level ──────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('c', {
        title: 'Bullet',
        isContainer: true,
        settings: { mdHeadingLevel: 1, mdListType: 'ul' },
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), '- Bullet', 'mdListType takes precedence over heading');
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
