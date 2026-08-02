/**
 * Verification for Markdown titleType / contentType assembly.
 * Run: node scripts/verify-assembly-3.4.mjs
 */
import {
  assemble,
  buildAssemblyItems,
  getReachableNodes,
  orderNodesForAssembly,
  normalizeDocumentType
} from '../src/model/assembler.js';
import {
  nodeToMarkdown,
  assembleMarkdown,
  translateMarkdown,
  normalizeTitleType,
  normalizeContentType,
  normalizeContainerType,
  emitTitleMarkdown,
  emitContentMarkdown,
  leafListFromLines,
  DEFAULT_TITLE_TYPE,
  DEFAULT_CONTENT_TYPE,
  DEFAULT_CONTAINER_TYPE,
  LIST_INDENT
} from '../src/model/translators/markdown.js';
import { createProject } from '../src/model/project.js';
import { createNode } from '../src/model/node.js';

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
    titleType: opts.titleType ?? 'h1',
    contentType: opts.contentType ?? 'paragraph',
    containerType: opts.containerType ?? 'none',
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
    settings: opts.settings || {}
  };
}

// ── 1. Normalizers + defaults ──────────────────────────
{
  eq(normalizeTitleType('h3'), 'h3', 'titleType h3');
  eq(normalizeTitleType('nope'), 'h1', 'titleType invalid → h1');
  eq(normalizeTitleType(undefined), 'h1', 'titleType unset → h1');
  eq(normalizeContentType('ul'), 'ul', 'contentType ul');
  eq(normalizeContentType('x'), 'paragraph', 'contentType invalid → paragraph');
  eq(normalizeContainerType('ul'), 'ul', 'containerType ul');
  eq(normalizeContainerType(''), 'none', 'containerType empty → none');
  eq(DEFAULT_TITLE_TYPE, 'h1', 'default titleType');
  eq(DEFAULT_CONTENT_TYPE, 'paragraph', 'default contentType');
  eq(DEFAULT_CONTAINER_TYPE, 'none', 'default containerType');
  eq(LIST_INDENT, '  ', 'list indent is 2 spaces');
}

// ── 2. Title rules ─────────────────────────────────────
{
  eq(
    emitTitleMarkdown({ title: 'Hello', titleType: 'h1' }),
    '# Hello',
    'h1 title'
  );
  eq(
    emitTitleMarkdown({ title: 'S', titleType: 'h2' }),
    '## S',
    'h2 title'
  );
  eq(
    emitTitleMarkdown({ title: 'Q', titleType: 'blockquote' }),
    '> Q',
    'blockquote title'
  );
  eq(
    emitTitleMarkdown({ title: 'ignored', titleType: 'hr' }),
    '---',
    'hr ignores title text'
  );
  eq(
    emitTitleMarkdown({ title: 'Just text', titleType: 'plain' }),
    'Just text',
    'plain title'
  );
  eq(
    emitTitleMarkdown({ title: '', titleType: 'h1' }),
    '',
    'empty title → no heading line'
  );
  eq(
    emitTitleMarkdown({ title: '  ', titleType: 'h1' }),
    '',
    'whitespace-only title → empty'
  );
  eq(
    emitTitleMarkdown({ title: '', titleType: 'hr' }),
    '---',
    'hr still emits with empty title'
  );
}

// ── 3. Content rules ───────────────────────────────────
{
  eq(
    emitContentMarkdown({ content: 'para\nline', contentType: 'paragraph' }),
    'para\nline',
    'paragraph as-is'
  );
  eq(
    emitContentMarkdown({ content: 'a\nb', contentType: 'plain' }),
    'a\nb',
    'plain content as-is'
  );
  eq(
    emitContentMarkdown({ content: 'one\ntwo\n\nthree', contentType: 'ul' }),
    '- one\n- two\n- three',
    'ul: non-empty lines become bullets'
  );
  eq(
    emitContentMarkdown({ content: 'a\nb\nc', contentType: 'ol' }),
    '1. a\n2. b\n3. c',
    'ol: numbered items'
  );
  eq(
    emitContentMarkdown({ content: 'const x = 1;', contentType: 'code' }),
    '```\nconst x = 1;\n```',
    'code fenced'
  );
  eq(
    emitContentMarkdown({ content: '', contentType: 'code' }),
    '',
    'empty code → nothing'
  );
  eq(
    emitContentMarkdown({ content: '  \n  ', contentType: 'ul' }),
    '',
    'blank-only list → nothing'
  );
}

// ── 4. nodeToMarkdown combines independently ───────────
{
  eq(
    nodeToMarkdown({
      title: 'Intro',
      content: 'Body text',
      titleType: 'h1',
      contentType: 'paragraph'
    }),
    '# Intro\nBody text',
    'h1 + paragraph'
  );
  eq(
    nodeToMarkdown({
      title: 'List section',
      content: 'apple\nbanana',
      titleType: 'h2',
      contentType: 'ul'
    }),
    '## List section\n- apple\n- banana',
    'h2 + ul independent'
  );
  eq(
    nodeToMarkdown({
      title: 'x',
      content: 'y',
      titleType: 'hr',
      contentType: 'code'
    }),
    '---\n```\ny\n```',
    'hr + code independent'
  );
  eq(
    nodeToMarkdown({
      title: '',
      content: 'only body',
      titleType: 'h1',
      contentType: 'paragraph'
    }),
    'only body',
    'empty title skipped'
  );
  eq(
    nodeToMarkdown({
      title: 'Only title',
      content: '',
      titleType: 'h3',
      contentType: 'paragraph'
    }),
    '### Only title',
    'empty content skipped'
  );
  eq(
    nodeToMarkdown({
      title: '',
      content: '',
      titleType: 'h1',
      contentType: 'paragraph'
    }),
    '',
    'fully empty node → empty string'
  );
}

// ── 5. assembleMarkdown: blank lines + tidy ────────────
{
  eq(
    assembleMarkdown([
      { title: 'A', content: 'a', titleType: 'h1', contentType: 'paragraph' },
      { title: 'B', content: 'b', titleType: 'h2', contentType: 'paragraph' }
    ]),
    '# A\na\n\n## B\nb',
    'nodes separated by blank line'
  );
  eq(
    assembleMarkdown([
      { title: '', content: '', titleType: 'h1', contentType: 'paragraph' },
      { title: 'Keep', content: 'me', titleType: 'h1', contentType: 'paragraph' }
    ]),
    '# Keep\nme',
    'empty nodes omitted'
  );
  eq(assembleMarkdown([]), '', 'empty list');
  eq(translateMarkdown([{ title: 'T', content: '', titleType: 'h1' }]), '# T', 'translateMarkdown alias');
}

// ── 6. Full assemble() dispatch for Markdown Head ──────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'markdown',
        content: 'HEAD_SKIP',
        title: 'Config'
      }),
      node('a', {
        title: 'Hello',
        content: 'World',
        titleType: 'h1',
        contentType: 'paragraph',
        position: { x: 0, y: 10 }
      }),
      node('b', {
        title: 'Items',
        content: 'one\ntwo',
        titleType: 'h2',
        contentType: 'ul',
        position: { x: 0, y: 20 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'a' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  });
  const out = assemble(p);
  assert(!out.includes('HEAD_SKIP'), 'Head content excluded');
  eq(
    out,
    '# Hello\nWorld\n\n## Items\n- one\n- two',
    'assemble() Code View Markdown source'
  );
}

// ── 7. Independence: change titleType does not touch contentType ─
{
  const n = {
    title: 'T',
    content: 'a\nb',
    titleType: 'h1',
    contentType: 'ul'
  };
  n.titleType = 'blockquote';
  eq(
    nodeToMarkdown(n),
    '> T\n- a\n- b',
    'titleType change keeps contentType ul'
  );
  n.contentType = 'ol';
  eq(
    nodeToMarkdown(n),
    '> T\n1. a\n2. b',
    'contentType change keeps titleType blockquote'
  );
}

// ── 8. New nodes default h1 + paragraph + container none ─
{
  const project = createProject();
  const n = createNode(project, 0, 0, 'Title', 'Body');
  eq(n.titleType, 'h1', 'createNode titleType default');
  eq(n.contentType, 'paragraph', 'createNode contentType default');
  eq(n.containerType, 'none', 'createNode containerType default');
}

// ── 9. Switch documentType to markdown ─────────────────
{
  eq(normalizeDocumentType('md'), 'markdown', 'md → markdown');
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('a', {
        title: 'T',
        content: 'c',
        titleType: 'h1',
        contentType: 'paragraph',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  assert(assemble(p).includes('c'), 'Plain still plain');
  p.nodes[0].documentType = 'markdown';
  eq(assemble(p), '# T\nc', 'Switch to markdown uses new translator');
}

// ── 10. buildAssemblyItems carries titleType/contentType ─
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'x',
        content: 'y',
        titleType: 'h3',
        contentType: 'code',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const order = orderNodesForAssembly(p, getReachableNodes(p));
  const items = buildAssemblyItems(p, order);
  eq(items[0].titleType, 'h3', 'items carry titleType');
  eq(items[0].contentType, 'code', 'items carry contentType');
}

// ── 11. Free-form not rewritten (paragraph) ────────────
{
  const weird = 'already **bold**\n  - fake list\n# not from assembler';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'Sec',
        content: weird,
        titleType: 'h1',
        contentType: 'paragraph',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(out.includes('already **bold**'), 'Free-form markdown preserved');
  assert(out.includes('  - fake list'), 'User indent preserved');
  assert(out.includes('# not from assembler'), 'User heading-like text left alone');
  assert(out.startsWith('# Sec\n'), 'Assembler adds structural title only');
}

// ── 12. Other formats untouched ────────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'k',
        content: '1',
        titleType: 'h1',
        contentType: 'ul',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(out.includes('"k"'), 'JSON path still uses JSON translator');
  assert(!out.includes('- 1'), 'Markdown contentType ignored under JSON');
}

// ── 13. Leaf ul/ol ≡ container ul/ol (isomorphic) ──────
{
  const leafOut = leafListFromLines('apple\nbanana\ncherry', 'ul');
  eq(leafOut, '- apple\n- banana\n- cherry', 'leaf ul lines');

  const containerForest = [
    {
      id: 'list',
      title: '',
      content: '',
      isContainer: true,
      containerType: 'ul',
      titleType: 'h1',
      contentType: 'paragraph',
      children: [
        { id: 'a', content: 'apple', title: '', isContainer: false, children: [] },
        { id: 'b', content: 'banana', title: '', isContainer: false, children: [] },
        { id: 'c', content: 'cherry', title: '', isContainer: false, children: [] }
      ]
    }
  ];
  const containerOut = assembleMarkdown(containerForest);
  eq(containerOut, leafOut, 'container ul ≡ leaf ul for same items');

  const leafOl = leafListFromLines('a\nb', 'ol');
  eq(leafOl, '1. a\n2. b', 'leaf ol');
  const containerOl = assembleMarkdown([
    {
      id: 'list',
      isContainer: true,
      containerType: 'ol',
      children: [
        { content: 'a', isContainer: false, children: [] },
        { content: 'b', isContainer: false, children: [] }
      ]
    }
  ]);
  eq(containerOl, leafOl, 'container ol ≡ leaf ol');
}

// ── 14. Nested list containers ─────────────────────────
{
  const nested = assembleMarkdown([
    {
      id: 'outer',
      isContainer: true,
      containerType: 'ul',
      title: '',
      content: '',
      children: [
        { id: 'a', content: 'outer-a', isContainer: false, children: [] },
        {
          id: 'inner',
          isContainer: true,
          containerType: 'ul',
          title: '',
          content: '',
          children: [
            { id: 'b', content: 'inner-b', isContainer: false, children: [] },
            { id: 'c', content: 'inner-c', isContainer: false, children: [] }
          ]
        }
      ]
    }
  ]);
  eq(
    nested,
    '- outer-a\n-\n  - inner-b\n  - inner-c',
    'nested ul containers indent with 2 spaces'
  );

  const nestedOl = assembleMarkdown([
    {
      id: 'outer',
      isContainer: true,
      containerType: 'ol',
      children: [
        { content: 'one', isContainer: false, children: [] },
        {
          id: 'inner',
          isContainer: true,
          containerType: 'ul',
          children: [{ content: 'bullet', isContainer: false, children: [] }]
        }
      ]
    }
  ]);
  eq(
    nestedOl,
    '1. one\n2.\n  - bullet',
    'mixed ol parent + ul child nests correctly'
  );
}

// ── 15. Multi-line list item body indentation ──────────
{
  const multi = assembleMarkdown([
    {
      id: 'list',
      isContainer: true,
      containerType: 'ul',
      children: [
        {
          content: 'first line\nsecond line\nthird',
          isContainer: false,
          children: []
        }
      ]
    }
  ]);
  eq(
    multi,
    '- first line\n  second line\n  third',
    'multi-line list item continues with indent'
  );
}

// ── 16. Full assemble() container path ─────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('list', {
        title: 'Shopping',
        titleType: 'h2',
        isContainer: true,
        containerType: 'ul',
        children: ['a', 'b'],
        position: { x: 0, y: 10 }
      }),
      node('a', {
        content: 'milk',
        parentId: 'list',
        position: { x: 0, y: 20 }
      }),
      node('b', {
        content: 'eggs',
        parentId: 'list',
        position: { x: 0, y: 30 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'list' },
      { id: 'e2', source: 'a', target: 'b' }
    ]
  });
  eq(
    assemble(p),
    '## Shopping\n- milk\n- eggs',
    'assemble: list container + title + children'
  );

  // Same content as leaf path
  const pLeaf = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('leaf', {
        title: 'Shopping',
        titleType: 'h2',
        content: 'milk\neggs',
        contentType: 'ul',
        position: { x: 0, y: 10 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'leaf' }]
  });
  eq(assemble(pLeaf), assemble(p), 'full assemble leaf path ≡ container path');
}

// ── 17. Empty list container emits no junk ─────────────
{
  eq(
    assembleMarkdown([
      {
        id: 'empty',
        isContainer: true,
        containerType: 'ul',
        title: '',
        content: '',
        children: []
      }
    ]),
    '',
    'empty ul container → empty'
  );
  eq(
    assembleMarkdown([
      {
        id: 'empty',
        isContainer: true,
        containerType: 'ul',
        title: 'Still',
        titleType: 'h3',
        content: '',
        children: []
      }
    ]),
    '### Still',
    'empty ul container with title → title only'
  );
}

// ── 18. Nested via full project assemble ───────────────
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('outer', {
        isContainer: true,
        containerType: 'ul',
        children: ['a', 'inner'],
        position: { x: 0, y: 10 }
      }),
      node('a', {
        content: 'top',
        parentId: 'outer',
        position: { x: 0, y: 20 }
      }),
      node('inner', {
        isContainer: true,
        containerType: 'ul',
        parentId: 'outer',
        children: ['b'],
        position: { x: 0, y: 30 }
      }),
      node('b', {
        content: 'nested',
        parentId: 'inner',
        position: { x: 0, y: 40 }
      })
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'outer' },
      // Multi-child containers only include linked siblings
      { id: 'e2', source: 'a', target: 'inner' }
    ]
  });
  eq(
    assemble(p),
    '- top\n-\n  - nested',
    'project assemble nested lists'
  );
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
