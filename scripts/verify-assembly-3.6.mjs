/**
 * Verification for ticket 3.6 — Plain Head indent gate + document type settings.
 * Run: node scripts/verify-assembly-3.6.mjs
 */
import {
  assemble,
  normalizeDocumentType,
  resolveHeadAssemblySettings,
  ensureHeadSettings
} from '../src/model/assembler.js';
import {
  translatePlain,
  firstLineIndent
} from '../src/model/translators/plain.js';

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

// ── 1. firstLineIndent unit ────────────────────────────
{
  eq(
    firstLineIndent('line1\nline2\n\npara2\ncont', 1, '  '),
    '  line1\nline2\n\n  para2\ncont',
    'firstLineIndent: first line of each paragraph only'
  );
  eq(firstLineIndent('hi', 0, '  '), 'hi', 'firstLineIndent depth 0 is identity');
  eq(
    firstLineIndent('  already', 1, '  '),
    '    already',
    'firstLineIndent prefixes; does not rewrite existing whitespace'
  );
  eq(firstLineIndent('', 2, '  '), '', 'firstLineIndent empty stays empty');
}

// ── 2. Default: no plain indent help → no hierarchy indent ─
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, settings: {} }),
      node('c', {
        isContainer: true,
        content: 'wrap',
        children: ['x'],
        position: { x: 0, y: 50 }
      }),
      node('x', {
        content: 'child',
        parentId: 'c',
        position: { x: 0, y: 100 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  const settings = resolveHeadAssemblySettings(p);
  eq(settings.plainIndentHelp, false, 'plainIndentHelp defaults off (opt-in)');
  eq(assemble(p), 'wrap\n\nchild', 'No assembler indent when Head indent help is off');
}

// ── 3. Indent help on → first-line only at hierarchy depth ─
{
  const multi = 'first\nsecond\n\nnextPara\ncont';
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        settings: { plainIndentHelp: true, indentSize: 2, codeSpacing: 'single' }
      }),
      node('c', {
        isContainer: true,
        content: 'parent',
        children: ['k'],
        position: { x: 0, y: 50 }
      }),
      node('k', {
        content: multi,
        parentId: 'c',
        position: { x: 0, y: 100 }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(
    assemble(p),
    'parent\n  first\nsecond\n\n  nextPara\ncont',
    'Indent help: first-line indent only for nested content'
  );
}

// ── 4. User whitespace preserved (no reformat) ─────────
{
  const weird = '  keep\n\talready\n  spaced';
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        settings: { plainIndentHelp: true, indentSize: 2 }
      }),
      node('a', { content: weird, position: { x: 0, y: 100 } })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  // depth 0 → no prefix; body unchanged
  eq(assemble(p), weird, 'Root free-form content never reformatted');
}

// ── 5. applyIndentation still affects depth when help on ─
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        settings: { plainIndentHelp: true, indentSize: 2, codeSpacing: 'single' }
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
  eq(
    assemble(p),
    'group\nchild',
    'When help on but container applyIndentation false → depth 0'
  );
}

// ── 6. indent size 4 + titles ──────────────────────────
{
  const p = baseProject({
    showTitlesInCodeView: true,
    nodes: [
      node('h1', {
        isHead: true,
        settings: {
          plainIndentHelp: true,
          indentSize: 4,
          codeSpacing: 'single'
        }
      }),
      node('c', {
        isContainer: true,
        title: 'Box',
        content: 'p',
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
  eq(
    assemble(p),
    '// Box\np\n    kid',
    '4-space first-line indent + title when help on'
  );
}

// ── 7. Head content never in output ────────────────────
{
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        content: 'HEAD_NOTES',
        documentType: 'plain',
        settings: { plainIndentHelp: true }
      }),
      node('a', { content: 'body', position: { x: 0, y: 10 } })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), 'body', 'Head content excluded');
  assert(!assemble(p).includes('HEAD_NOTES'), 'Head notes not in Code View');
}

// ── 8. documentType normalize still works ──────────────
{
  eq(normalizeDocumentType('json'), 'json', 'json type normalize');
  eq(normalizeDocumentType('YAML'), 'yaml', 'yaml type normalize');
}

// ── 9. ensureHeadSettings + resolve plainIndentHelp ────
{
  const head = node('h1', { isHead: true });
  const s = ensureHeadSettings(head);
  assert(s && typeof s === 'object', 'ensureHeadSettings creates object');
  s.plainIndentHelp = true;
  s.indentSize = 4;
  const p = baseProject({ nodes: [head] });
  const resolved = resolveHeadAssemblySettings(p, head);
  eq(resolved.plainIndentHelp, true, 'resolve plainIndentHelp true');
  eq(resolved.indentSize, 4, 'resolve indentSize');
}

// ── 10. translatePlain respects plainIndentHelp option ─
{
  const items = [
    { id: '1', content: 'a\nb', indentDepth: 0 },
    { id: '2', content: 'c\nd', indentDepth: 1 }
  ];
  eq(
    translatePlain(items, {
      spacing: 'single',
      indentSize: 2,
      plainIndentHelp: false
    }),
    'a\nb\nc\nd',
    'translatePlain help off ignores depth'
  );
  eq(
    translatePlain(items, {
      spacing: 'single',
      indentSize: 2,
      plainIndentHelp: true
    }),
    'a\nb\n  c\nd',
    'translatePlain help on first-line only'
  );
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
