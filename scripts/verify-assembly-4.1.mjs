/**
 * Verification for ticket 4.1 — empty containers + pre-structured content.
 *
 * Across Plain / JSON / YAML / Markdown:
 * 1. Empty containers still emit key/title with empty structure (outline visible).
 * 2. Pre-structured free-form body text is left completely alone (no smart-comma
 *    rewrite, no re-parse, no strip of user interior whitespace beyond structural
 *    padding the graph adds around content).
 *
 * Run: node scripts/verify-assembly-4.1.mjs
 */
import { assemble } from '../src/model/assembler.js';
import {
  translateJson,
  isPrestructuredJson,
  applySmartCommasToLines
} from '../src/model/translators/json.js';
import { translateYaml } from '../src/model/translators/yaml.js';
import { translateMarkdown } from '../src/model/translators/markdown.js';
import { translatePlain } from '../src/model/translators/plain.js';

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

// ════════════════════════════════════════════════════════
// Helpers
// ════════════════════════════════════════════════════════
{
  assert(isPrestructuredJson('{"a":1}'), 'single-line object is prestructured');
  assert(isPrestructuredJson('[\n  1,\n  2\n]'), 'multi-line array is prestructured');
  assert(
    isPrestructuredJson('  {\n  "a": 1\n}  '),
    'prestructured trims outer whitespace for detect'
  );
  assert(!isPrestructuredJson('1\n2\n3'), 'value pieces are not prestructured');
  assert(!isPrestructuredJson('"hello"'), 'quoted string alone is not prestructured');
  assert(!isPrestructuredJson('{ incomplete'), 'unbalanced open is not prestructured');
  assert(!isPrestructuredJson(''), 'empty is not prestructured');

  // Smart commas still exist for dual-path value pieces (3.8)
  eq(
    applySmartCommasToLines('1\n2\n3'),
    '1,\n2,\n3',
    'smart commas still help non-prestructured multi-line pieces'
  );
}

// ════════════════════════════════════════════════════════
// JSON — empty containers
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('c', {
        title: 'meta',
        isContainer: true,
        children: [],
        content: ''
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), '{\n  "meta": {}\n}', 'JSON empty object container emits key + {}');
}

{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('c', {
        title: 'items',
        isContainer: true,
        children: [],
        content: '',
        settings: { jsonIsArray: true }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), '{\n  "items": []\n}', 'JSON empty array container emits key + []');
}

{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('outer', {
        title: 'outer',
        isContainer: true,
        children: ['inner'],
        content: ''
      }),
      node('inner', {
        title: 'inner',
        isContainer: true,
        parentId: 'outer',
        children: [],
        content: ''
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'outer' }]
  });
  eq(
    assemble(p),
    '{\n  "outer": {\n    "inner": {}\n  }\n}',
    'JSON nested empty containers keep outline'
  );
}

{
  // Empty leaf array (jsonIsArray, no content)
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'tags',
        content: '',
        settings: { jsonIsArray: true }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), '{\n  "tags": []\n}', 'JSON empty leaf array emits []');
}

// ════════════════════════════════════════════════════════
// JSON — pre-structured content left alone
// ════════════════════════════════════════════════════════
{
  const body = '{\n  "a": 1,\n  "b": 2\n}';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', { title: 'payload', content: body })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  // Must contain the user body intact (no smart-comma after `{`)
  assert(!out.includes('{,'), 'JSON prestruct leaf: no smart-comma after opening brace');
  assert(out.includes('"a": 1'), 'JSON prestruct leaf: interior key present');
  assert(out.includes('"b": 2'), 'JSON prestruct leaf: second key present');
  // Exact: structural key + body with continuation pad, user interior spaces kept
  eq(
    out,
    '{\n  "payload": {\n    "a": 1,\n    "b": 2\n  }\n}',
    'JSON prestruct multi-line object leaf: body alone + structural pad'
  );
}

{
  // Single-line prestructured (already worked; regression lock)
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', {
        title: 'payload',
        content: '{"x": 1, "y": [2, 3]}'
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "payload": {"x": 1, "y": [2, 3]}\n}',
    'JSON prestruct single-line object leaf unchanged'
  );
}

{
  // Prestructured multi-line array as object-leaf value
  const body = '[\n  1,\n  2\n]';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', { title: 'nums', content: body })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(!out.includes('[,'), 'JSON prestruct array leaf: no smart-comma after [');
  eq(
    out,
    '{\n  "nums": [\n    1,\n    2\n  ]\n}',
    'JSON prestruct multi-line array leaf: body alone + structural pad'
  );
}

{
  // Prestructured free-form alone in object container: body is the complete
  // value (no double-nested braces). Graph only adds the key.
  const body = '{\n  "a": 1,\n  "b": 2\n}';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('c', {
        title: 'wrap',
        isContainer: true,
        children: [],
        content: body
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  const out = assemble(p);
  assert(!out.includes('{,'), 'JSON prestruct in container: no smart-comma corruption');
  eq(
    out,
    '{\n  "wrap": {\n    "a": 1,\n    "b": 2\n  }\n}',
    'JSON prestruct alone in object container: body is value (no double wrap)'
  );
}

{
  // Compact layout must not fold/rewrite prestructured multi-line body
  const body = '{\n  "a": 1,\n  "b": 2\n}';
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'json',
        settings: { jsonLayout: 'compact' }
      }),
      node('a', { title: 'payload', content: body })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(p);
  assert(!out.includes('{,'), 'JSON compact prestruct: no smart-comma fold corruption');
  // Compact must not fold prestructured multi-line into one comma-joined line;
  // structural continuation pad is still allowed (graph layout around body).
  eq(
    out,
    '{\n  "payload": {\n    "a": 1,\n    "b": 2\n  }\n}',
    'JSON compact prestruct: body alone + structural pad (not folded)'
  );
}

{
  // Dual-path value pieces still get smart commas (not prestructured)
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', { title: 'coords', content: '10\n20\n30' })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '{\n  "coords": 10,\n  20,\n  30\n}',
    'JSON dual-path multi-line pieces still smart-comma (3.8 unchanged)'
  );
}

// ════════════════════════════════════════════════════════
// YAML — empty containers
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('c', { title: 'meta', isContainer: true, children: [], content: '' })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), 'meta: {}', 'YAML empty mapping emits key + {}');
}

{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('c', {
        title: 'items',
        isContainer: true,
        children: [],
        content: '',
        settings: { yamlIsSequence: true }
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), 'items: []', 'YAML empty sequence emits key + []');
}

{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('outer', {
        title: 'outer',
        isContainer: true,
        children: ['inner']
      }),
      node('inner', {
        title: 'inner',
        isContainer: true,
        parentId: 'outer',
        children: []
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'outer' }]
  });
  eq(assemble(p), 'outer:\n  inner: {}', 'YAML nested empty keeps outline');
}

// ════════════════════════════════════════════════════════
// YAML — pre-structured content left alone
// ════════════════════════════════════════════════════════
{
  const body = 'name: Ada\nage: 30';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', { title: 'person', content: body })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'person:\n  name: Ada\n  age: 30',
    'YAML prestruct multi-line under key: body alone + structural indent'
  );
}

{
  // Blank lines inside free-form preserved
  const body = 'name: Ada\n\nage: 30';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', { title: 'person', content: body })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'person:\n  name: Ada\n\n  age: 30',
    'YAML prestruct: blank lines inside body preserved'
  );
}

{
  // User indent inside body preserved (structural pad adds; does not rewrite interior)
  const body = 'nested:\n  x: 1';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', { title: 'root', content: body })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    'root:\n  nested:\n    x: 1',
    'YAML prestruct: user interior indent kept under structural pad'
  );
}

// ════════════════════════════════════════════════════════
// Markdown — empty containers
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('c', {
        title: 'Section',
        isContainer: true,
        children: [],
        content: '',
        titleType: 'h2'
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), '## Section', 'MD empty container emits heading (outline)');
}

{
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('c', {
        title: 'Todos',
        isContainer: true,
        children: [],
        content: '',
        containerType: 'ul',
        titleType: 'h2'
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  eq(assemble(p), '## Todos', 'MD empty list container still emits title heading');
}

// ════════════════════════════════════════════════════════
// Markdown — pre-structured content left alone
// ════════════════════════════════════════════════════════
{
  const body =
    '## Nested\n\n- a\n- b\n\n```js\nconsole.log(1)\n```';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: 'Doc',
        content: body,
        contentType: 'plain',
        titleType: 'h1'
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(
    assemble(p),
    '# Doc\n## Nested\n\n- a\n- b\n\n```js\nconsole.log(1)\n```',
    'MD prestruct body (plain contentType) left alone under title'
  );
}

{
  // No title — body is the whole document fragment
  const body = '## Nested\n\n- a\n- b';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'markdown' }),
      node('a', {
        title: '',
        content: body,
        contentType: 'paragraph',
        titleType: 'plain'
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), body, 'MD prestruct paragraph body unchanged when no title');
}

// ════════════════════════════════════════════════════════
// Plain — empty containers + pre-structured
// ════════════════════════════════════════════════════════
{
  const p = baseProject({
    showTitlesInCodeView: true,
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('c', {
        title: 'Section',
        isContainer: true,
        children: [],
        content: ''
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  // Title comment keeps outline; empty body contributes empty part under double spacing
  const out = assemble(p);
  assert(out.startsWith('// Section'), 'Plain empty container: title comment for outline');
}

{
  const code = 'function foo() {\n  return 1;\n}';
  const p = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('a', { title: 'x', content: code })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  eq(assemble(p), code, 'Plain prestruct content emitted verbatim');
}

{
  // First-line indent help only prefixes; does not rewrite interior lines
  const code = 'function foo() {\n  return 1;\n}';
  const p = baseProject({
    nodes: [
      node('h1', {
        isHead: true,
        documentType: 'plain',
        settings: { plainIndentHelp: true, indentSize: 2 }
      }),
      node('c', {
        title: 'outer',
        isContainer: true,
        children: ['a'],
        content: ''
      }),
      node('a', {
        title: 'x',
        content: code,
        parentId: 'c'
      })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c' }]
  });
  const out = assemble(p);
  // First non-empty line of the code node gets indent; continuation lines untouched
  assert(
    out.includes('  function foo() {'),
    'Plain indent help prefixes first line only'
  );
  assert(
    out.includes('\n  return 1;'),
    'Plain prestruct: interior indentation left alone'
  );
  assert(
    !out.includes('    return 1;'),
    'Plain indent help does not re-indent continuation lines'
  );
}

// ════════════════════════════════════════════════════════
// Translator unit seams (direct)
// ════════════════════════════════════════════════════════
{
  eq(
    translateJson([
      { id: 'c', title: 'meta', content: '', isContainer: true, children: [] }
    ]),
    '{\n  "meta": {}\n}',
    'translateJson empty container'
  );

  const body = '{\n  "a": 1,\n  "b": 2\n}';
  const out = translateJson([
    { id: 'a', title: 'payload', content: body, children: [] }
  ]);
  assert(!out.includes('{,'), 'translateJson prestruct: no {, corruption');
  eq(
    out,
    '{\n  "payload": {\n    "a": 1,\n    "b": 2\n  }\n}',
    'translateJson prestruct multi-line exact'
  );
}

{
  eq(
    translateYaml([
      { id: 'c', title: 'meta', content: '', isContainer: true, children: [] }
    ]),
    'meta: {}',
    'translateYaml empty container'
  );
  eq(
    translateYaml([
      {
        id: 'a',
        title: 'person',
        content: 'name: Ada\nage: 30',
        children: []
      }
    ]),
    'person:\n  name: Ada\n  age: 30',
    'translateYaml prestruct multi-line'
  );
}

{
  eq(
    translateMarkdown([
      {
        id: 'c',
        title: 'Section',
        content: '',
        isContainer: true,
        children: [],
        titleType: 'h2'
      }
    ]),
    '## Section',
    'translateMarkdown empty heading container'
  );
  const body = '## Nested\n\n- a\n- b';
  eq(
    translateMarkdown([
      {
        id: 'a',
        title: '',
        content: body,
        contentType: 'plain',
        titleType: 'plain',
        children: []
      }
    ]),
    body,
    'translateMarkdown prestruct body alone'
  );
}

{
  eq(
    translatePlain(
      [{ id: 'c', title: 'Section', content: '', indentDepth: 0 }],
      { showTitles: true }
    ),
    '// Section\n\n',
    'translatePlain empty with title outline'
  );
  const code = 'function foo() {\n  return 1;\n}';
  eq(
    translatePlain([{ id: 'a', title: '', content: code, indentDepth: 0 }]),
    code,
    'translatePlain prestruct verbatim'
  );
}

// ── summary ────────────────────────────────────────────
if (failed > 0) {
  console.error(`\n${failed} FAILED`);
  process.exit(1);
}
console.log('\nALL PASSED');
