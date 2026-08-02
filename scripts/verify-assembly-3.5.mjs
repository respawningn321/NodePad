/**
 * Verification for ticket 3.5 — type-specific settings cleanup.
 * Residual Head controls are filtered by document type; dual-path flags
 * stay on-node (not residual). Residual settings still affect Code View.
 * Run: node scripts/verify-assembly-3.5.mjs
 */
import {
  assemble,
  residualHeadControls,
  normalizeDocumentType
} from '../src/model/assembler.js';
import {
  setState,
  getState,
  setCodeSpacing,
  setIndentSize,
  setJsonLayout,
  setPlainIndentHelp,
  setJsonIsArray,
  setYamlIsSequence,
  setDocumentType,
  getHeadAssemblySettings
} from '../src/state.js';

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

function deepEq(a, b, msg) {
  const sa = JSON.stringify(a);
  const sb = JSON.stringify(b);
  if (sa !== sb) {
    failed += 1;
    console.error('FAIL:', msg);
    console.error('  expected:', sb);
    console.error('  actual:  ', sa);
  } else {
    console.log('ok:', msg);
  }
}

// ── 1. residualHeadControls per document type ──────────
{
  deepEq(
    residualHeadControls('plain'),
    {
      spacing: true,
      plainIndentHelp: true,
      indentSize: true,
      jsonLayout: false,
      structureOnNodesOnly: false
    },
    'plain: spacing + indent help + indent size'
  );
  deepEq(
    residualHeadControls('json'),
    {
      spacing: false,
      plainIndentHelp: false,
      indentSize: true,
      jsonLayout: true,
      structureOnNodesOnly: false
    },
    'json: layout + indent only (no spacing)'
  );
  deepEq(
    residualHeadControls('yaml'),
    {
      spacing: false,
      plainIndentHelp: false,
      indentSize: true,
      jsonLayout: false,
      structureOnNodesOnly: false
    },
    'yaml: indent only'
  );
  deepEq(
    residualHeadControls('yml'),
    residualHeadControls('yaml'),
    'yml aliases yaml residual controls'
  );
  deepEq(
    residualHeadControls('markdown'),
    {
      spacing: false,
      plainIndentHelp: false,
      indentSize: false,
      jsonLayout: false,
      structureOnNodesOnly: true
    },
    'markdown: structure is on-node only'
  );
  deepEq(
    residualHeadControls('md'),
    residualHeadControls('markdown'),
    'md aliases markdown residual controls'
  );

  // Structural flags are never residual Head controls
  for (const t of ['plain', 'json', 'yaml', 'markdown']) {
    const c = residualHeadControls(t);
    assert(
      !('jsonIsArray' in c) && !('yamlIsSequence' in c),
      `${t}: no object/array or mapping/sequence in residual Head controls`
    );
  }
}

// ── 2. Residual settings still drive live assembly ─────
function headProject(docType, settings = {}) {
  return {
    version: 2,
    name: 'test',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'h1',
        title: 'Root',
        content: '',
        position: { x: 0, y: 0 },
        width: 280,
        height: 120,
        collapsed: false,
        isHead: true,
        documentType: docType,
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { ...settings }
      },
      {
        id: 'a',
        title: 'key',
        content: '1\n2',
        position: { x: 0, y: 40 },
        width: 320,
        height: 160,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: {}
      }
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  };
}

// Plain: spacing residual
{
  setState(headProject('plain'));
  setCodeSpacing('single', 'h1');
  eq(getHeadAssemblySettings('h1').codeSpacing, 'single', 'plain spacing stored');
  eq(assemble(getState()), '1\n2', 'plain single spacing (one node → no gap)');
  setCodeSpacing('double', 'h1');
  // still one node — spacing only shows between multiple; indent help separate
  assert(assemble(getState()).includes('1'), 'plain still assembles after spacing change');
}

// Plain: first-line indent residual (container depth gates help)
{
  setState(
    headProject('plain', { plainIndentHelp: false, indentSize: 2 })
  );
  const p = getState();
  p.nodes.push({
    id: 'c',
    title: 'wrap',
    content: 'container-note',
    position: { x: 0, y: 20 },
    width: 400,
    height: 240,
    collapsed: false,
    isHead: false,
    documentType: 'plain',
    isContainer: true,
    parentId: null,
    children: ['a'],
    applyIndentation: true,
    settings: {}
  });
  const a = p.nodes.find(n => n.id === 'a');
  a.parentId = 'c';
  a.content = 'hello\nworld';
  p.edges = [
    { id: 'e1', source: 'h1', target: 'c' },
    { id: 'e2', source: 'c', target: 'a' }
  ];
  setState(p);

  const off = assemble(getState());
  assert(
    off.includes('hello\nworld') && !off.includes('  hello'),
    'indent help off: no first-line indent on nested content'
  );

  setPlainIndentHelp(true, 'h1');
  const on = assemble(getState());
  assert(
    on.includes('  hello\nworld'),
    'indent help on: first line of nested content indented'
  );
  assert(
    !on.includes('  hello\n  world'),
    'indent help: continuation line not assembler-indented'
  );
}

// JSON: layout residual (title=key object wrapper around array value)
{
  setState(headProject('json', { jsonLayout: 'pretty', indentSize: 2 }));
  setJsonIsArray('a', true);
  eq(
    assemble(getState()),
    '{\n  "key": [\n    1,\n    2\n  ]\n}',
    'json pretty residual layout'
  );
  setJsonLayout('compact', 'h1');
  // Compact folds each object/array node to one line; root still multi-line
  // when the single child is its own compact line under the outer braces.
  eq(
    assemble(getState()),
    '{\n  "key": [ 1, 2 ]\n}',
    'json compact residual layout live'
  );
  setIndentSize(4, 'h1');
  setJsonLayout('pretty', 'h1');
  eq(
    assemble(getState()),
    '{\n    "key": [\n        1,\n        2\n    ]\n}',
    'json indent size residual live'
  );
}

// YAML: indent residual
{
  setState(headProject('yaml', { indentSize: 2 }));
  setYamlIsSequence('a', true);
  eq(
    assemble(getState()),
    'key:\n  - 1\n  - 2',
    'yaml sequence (structure on-node)'
  );
  setYamlIsSequence('a', false);
  const p = getState();
  p.nodes.find(n => n.id === 'a').title = 'items';
  p.nodes.find(n => n.id === 'a').content = 'x';
  setState(p);
  setIndentSize(4, 'h1');
  eq(assemble(getState()), 'items: x', 'yaml scalar mapping (indent unused for flat)');
  // nested child under mapping container
  {
    const proj = headProject('yaml', { indentSize: 4 });
    proj.nodes[1] = {
      id: 'parent',
      title: 'outer',
      content: '',
      position: { x: 0, y: 40 },
      width: 320,
      height: 160,
      collapsed: false,
      isHead: false,
      documentType: 'plain',
      isContainer: true,
      parentId: null,
      children: ['child'],
      applyIndentation: true,
      settings: {}
    };
    proj.nodes.push({
      id: 'child',
      title: 'inner',
      content: 'v',
      position: { x: 10, y: 80 },
      width: 280,
      height: 120,
      collapsed: false,
      isHead: false,
      documentType: 'plain',
      isContainer: false,
      parentId: 'parent',
      children: [],
      applyIndentation: true,
      settings: {}
    });
    proj.edges = [
      { id: 'e1', source: 'h1', target: 'parent' },
      { id: 'e2', source: 'parent', target: 'child' }
    ];
    setState(proj);
    eq(
      assemble(getState()),
      'outer:\n    inner: v',
      'yaml indent size residual (4 spaces)'
    );
  }
}

// ── 3. Dual-path isomorphism still holds (3.7 / 3.9 smoke) ──
{
  // JSON array: leaf lines ≡ container children (title=key wrapper)
  const leafJson = {
    version: 2,
    name: 't',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'h1',
        title: '',
        content: '',
        position: { x: 0, y: 0 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: true,
        documentType: 'json',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { jsonLayout: 'pretty', indentSize: 2 }
      },
      {
        id: 'leaf',
        title: 'items',
        content: '1\n2',
        position: { x: 0, y: 40 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { jsonIsArray: true }
      }
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'leaf' }]
  };
  setState(structuredClone(leafJson));
  const leafArr = assemble(getState());

  setState({
    ...structuredClone(leafJson),
    nodes: [
      leafJson.nodes[0],
      {
        id: 'box',
        title: 'items',
        content: '',
        position: { x: 0, y: 40 },
        width: 300,
        height: 200,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: true,
        parentId: null,
        children: ['c1', 'c2'],
        applyIndentation: true,
        settings: { jsonIsArray: true }
      },
      {
        id: 'c1',
        title: '',
        content: '1',
        position: { x: 10, y: 80 },
        width: 160,
        height: 80,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: 'box',
        children: [],
        applyIndentation: true,
        settings: {}
      },
      {
        id: 'c2',
        title: '',
        content: '2',
        position: { x: 10, y: 180 },
        width: 160,
        height: 80,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: 'box',
        children: [],
        applyIndentation: true,
        settings: {}
      }
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'box' },
      { id: 'e2', source: 'box', target: 'c1' },
      { id: 'e3', source: 'c1', target: 'c2' }
    ]
  });
  const contArr = assemble(getState());
  eq(leafArr, contArr, '3.7 dual-path: leaf array ≡ container array');
  eq(
    leafArr,
    '{\n  "items": [\n    1,\n    2\n  ]\n}',
    '3.7 expected pretty array under key'
  );
}

{
  // YAML sequence dual-path
  const leafYaml = {
    version: 2,
    name: 't',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'h1',
        title: '',
        content: '',
        position: { x: 0, y: 0 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: true,
        documentType: 'yaml',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { indentSize: 2 }
      },
      {
        id: 'leaf',
        title: 'items',
        content: 'a\nb',
        position: { x: 0, y: 40 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { yamlIsSequence: true }
      }
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'leaf' }]
  };
  setState(structuredClone(leafYaml));
  const leafSeq = assemble(getState());

  setState({
    ...structuredClone(leafYaml),
    nodes: [
      leafYaml.nodes[0],
      {
        id: 'box',
        title: 'items',
        content: '',
        position: { x: 0, y: 40 },
        width: 300,
        height: 200,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: true,
        parentId: null,
        children: ['c1', 'c2'],
        applyIndentation: true,
        settings: { yamlIsSequence: true }
      },
      {
        id: 'c1',
        title: '',
        content: 'a',
        position: { x: 10, y: 80 },
        width: 160,
        height: 80,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: 'box',
        children: [],
        applyIndentation: true,
        settings: {}
      },
      {
        id: 'c2',
        title: '',
        content: 'b',
        position: { x: 10, y: 180 },
        width: 160,
        height: 80,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: 'box',
        children: [],
        applyIndentation: true,
        settings: {}
      }
    ],
    edges: [
      { id: 'e1', source: 'h1', target: 'box' },
      { id: 'e2', source: 'box', target: 'c1' },
      { id: 'e3', source: 'c1', target: 'c2' }
    ]
  });
  const contSeq = assemble(getState());
  eq(leafSeq, contSeq, '3.9 dual-path: leaf sequence ≡ container sequence');
  eq(leafSeq, 'items:\n  - a\n  - b', '3.9 expected sequence under key');
}

// 3.8 JSON object dual-path: leaf multi-line value ≡ container children values
{
  const leafObj = {
    version: 2,
    name: 't',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'h1',
        title: '',
        content: '',
        position: { x: 0, y: 0 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: true,
        documentType: 'json',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { jsonLayout: 'pretty', indentSize: 2 }
      },
      {
        id: 'leaf',
        title: 'person',
        content: '"a"\n"b"',
        position: { x: 0, y: 40 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { jsonIsArray: false }
      }
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'leaf' }]
  };
  setState(structuredClone(leafObj));
  eq(
    assemble(getState()),
    '{\n  "person": "a",\n  "b"\n}',
    '3.8 object dual-path: title=key, multi-line value smart commas + indent'
  );
}

// 3.10 YAML mapping dual-path: multi-line value block under key
{
  setState({
    version: 2,
    name: 't',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'h1',
        title: '',
        content: '',
        position: { x: 0, y: 0 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: true,
        documentType: 'yaml',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { indentSize: 2 }
      },
      {
        id: 'leaf',
        title: 'note',
        content: 'line1\nline2',
        position: { x: 0, y: 40 },
        width: 200,
        height: 100,
        collapsed: false,
        isHead: false,
        documentType: 'plain',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: { yamlIsSequence: false }
      }
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'leaf' }]
  });
  eq(
    assemble(getState()),
    'note:\n  line1\n  line2',
    '3.10 mapping dual-path: multi-line value under key'
  );
}

// ── 4. Document type change keeps residual controls consistent ──
{
  setState(headProject('plain'));
  eq(normalizeDocumentType(getState().nodes[0].documentType), 'plain', 'start plain');
  setDocumentType('json', 'h1');
  deepEq(
    residualHeadControls(getState().nodes.find(n => n.id === 'h1').documentType),
    residualHeadControls('json'),
    'after switch to json, residual map matches json'
  );
  setDocumentType('markdown', 'h1');
  assert(
    residualHeadControls('markdown').structureOnNodesOnly,
    'markdown residual is on-node only'
  );
}

if (failed > 0) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log('\nAll 3.5 checks passed.');
