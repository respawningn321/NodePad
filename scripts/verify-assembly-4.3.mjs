/**
 * Verification for ticket 4.3 — save/load + v0 project migration.
 * Run: node scripts/verify-assembly-4.3.mjs
 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import {
  createProject,
  loadProject,
  serializeProject,
  migrateProject,
  isLegacyProjectData,
  finalizeProject,
  normalizeProjectData,
  PROJECT_VERSION
} from '../src/model/project.js';
import { assemble } from '../src/model/assembler.js';
import { loadIntoState, getState, setState } from '../src/state.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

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

// ════════════════════════════════════════════════════════
// isLegacyProjectData
// ════════════════════════════════════════════════════════
{
  assert(isLegacyProjectData({ version: 1, nodes: [], edges: [] }), 'v1 is legacy');
  assert(isLegacyProjectData({ nodes: [], edges: [] }), 'missing version is legacy');
  assert(
    isLegacyProjectData({ headId: 'h', nodes: [], edges: [] }),
    'headId without activeHeadId is legacy'
  );
  assert(
    isLegacyProjectData({
      version: 2,
      headId: 'h',
      nodes: [],
      edges: []
    }),
    'version 2 + headId without activeHeadId still migrates'
  );
  assert(
    !isLegacyProjectData({
      version: 2,
      activeHeadId: null,
      nodes: [],
      edges: []
    }),
    'clean v2 is not legacy'
  );
  eq(PROJECT_VERSION, 2, 'PROJECT_VERSION is 2');
}

// ════════════════════════════════════════════════════════
// v0 fixture migration
// ════════════════════════════════════════════════════════
{
  const raw = readFileSync(
    join(root, '.scratch/fixtures/v0-sample.json'),
    'utf8'
  );
  const data = JSON.parse(raw);
  assert(isLegacyProjectData(data), 'fixture is legacy');

  const project = loadProject(raw);
  eq(project.version, 2, 'migrated version is 2');
  eq(project.activeHeadId, 'head1', 'headId → activeHeadId');
  assert(!('headId' in project) || project.headId == null, 'legacy headId not kept');

  const head = project.nodes.find(n => n.id === 'head1');
  assert(head && head.isHead === true, 'legacy head node isHead true');
  eq(head.documentType, 'plain', 'documentType defaults to plain');

  const n1 = project.nodes.find(n => n.id === 'n1');
  assert(n1 && !n1.isContainer, 'nodes without container flags stay normal');
  eq(n1.content, 'hello from v0', 'node content preserved on migrate');

  assert(
    project.openTabIds.includes('head1'),
    'active Head listed in openTabIds after migrate'
  );

  // Assembles without throw
  setState(project);
  const out = assemble(getState());
  assert(out.includes('hello from v0'), 'migrated project assembles content');
  assert(out.includes('second block'), 'migrated second node assembles');
}

// headId-only (no version field)
{
  const data = {
    name: 'no-ver',
    headId: 'h',
    nodes: [
      {
        id: 'h',
        title: '',
        content: '',
        position: { x: 0, y: 0 }
      },
      {
        id: 'a',
        title: '',
        content: 'body',
        position: { x: 0, y: 50 }
      }
    ],
    edges: [{ id: 'e1', source: 'h', target: 'a' }]
  };
  const p = loadProject(data);
  eq(p.version, 2, 'no-version → version 2');
  eq(p.activeHeadId, 'h', 'headId becomes activeHeadId');
  assert(p.nodes.find(n => n.id === 'h').isHead, 'head marked isHead');
}

// ════════════════════════════════════════════════════════
// v0.1 fields round-trip
// ════════════════════════════════════════════════════════
{
  const original = {
    version: 2,
    name: 'roundtrip',
    activeHeadId: 'h1',
    openTabIds: ['h1'],
    showTitlesInCodeView: false,
    codeSpacing: 'single',
    codeViewOpen: true,
    viewport: { x: 10, y: 20, zoom: 1.5 },
    nodes: [
      {
        id: 'h1',
        title: 'File',
        content: '',
        isHead: true,
        documentType: 'json',
        position: { x: 0, y: 0 },
        width: 320,
        height: 160,
        settings: { indentSize: 4, jsonLayout: 'compact' }
      },
      {
        id: 'c1',
        title: 'meta',
        content: '',
        isContainer: true,
        parentId: null,
        children: ['leaf'],
        applyIndentation: true,
        position: { x: 0, y: 100 },
        width: 400,
        height: 300,
        settings: { jsonIsArray: false },
        titleType: 'h2',
        contentType: 'plain',
        containerType: 'none'
      },
      {
        id: 'leaf',
        title: 'name',
        content: '"Ada"',
        parentId: 'c1',
        isContainer: false,
        position: { x: 20, y: 140 },
        settings: {}
      }
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'c1' }]
  };

  const loaded = loadProject(original);
  const text = serializeProject(loaded);
  assert(text.includes('\n  '), 'pretty-printed JSON (indent 2)');
  assert(!text.includes('"headId"'), 'serialize does not emit headId');

  const again = loadProject(text);
  eq(again.version, 2, 'round-trip version');
  eq(again.name, 'roundtrip', 'round-trip name');
  eq(again.activeHeadId, 'h1', 'round-trip activeHeadId');
  eq(again.codeSpacing, 'single', 'round-trip codeSpacing');
  eq(again.showTitlesInCodeView, false, 'round-trip showTitles');
  eq(again.viewport.zoom, 1.5, 'round-trip viewport.zoom');

  const head = again.nodes.find(n => n.id === 'h1');
  eq(head.documentType, 'json', 'round-trip documentType');
  eq(head.settings.indentSize, 4, 'round-trip Head settings.indentSize');
  eq(head.settings.jsonLayout, 'compact', 'round-trip jsonLayout');

  const c1 = again.nodes.find(n => n.id === 'c1');
  assert(c1.isContainer === true, 'round-trip isContainer');
  assert(c1.children.includes('leaf'), 'round-trip children');
  eq(c1.applyIndentation, true, 'round-trip applyIndentation');
  eq(c1.titleType, 'h2', 'round-trip titleType');

  const leaf = again.nodes.find(n => n.id === 'leaf');
  eq(leaf.parentId, 'c1', 'round-trip parentId');
  eq(leaf.content, '"Ada"', 'round-trip content');

  // Structural identity after second serialize
  const text2 = serializeProject(again);
  const third = loadProject(text2);
  eq(
    JSON.stringify(third.nodes.map(n => ({ id: n.id, content: n.content, parentId: n.parentId, isHead: n.isHead, documentType: n.documentType, isContainer: n.isContainer, settings: n.settings }))),
    JSON.stringify(again.nodes.map(n => ({ id: n.id, content: n.content, parentId: n.parentId, isHead: n.isHead, documentType: n.documentType, isContainer: n.isContainer, settings: n.settings }))),
    'double round-trip preserves graph structure fields'
  );
}

// Forward-compatible unknown fields
{
  const data = {
    version: 2,
    name: 'fwd',
    activeHeadId: null,
    openTabIds: [],
    futureFlag: true,
    nodes: [
      {
        id: 'a',
        title: '',
        content: 'x',
        position: { x: 0, y: 0 },
        experimentalColor: '#ff00ff'
      }
    ],
    edges: []
  };
  const p = loadProject(data);
  assert(p.futureFlag === true, 'unknown top-level field preserved on load');
  const a = p.nodes.find(n => n.id === 'a');
  eq(a.experimentalColor, '#ff00ff', 'unknown node field preserved on load');
  const text = serializeProject(p);
  const again = loadProject(text);
  assert(again.futureFlag === true, 'unknown top-level survives serialize round-trip');
  eq(
    again.nodes.find(n => n.id === 'a').experimentalColor,
    '#ff00ff',
    'unknown node field survives serialize round-trip'
  );
}

// loadIntoState / createProject
{
  const empty = createProject();
  eq(empty.version, 2, 'createProject version 2');
  eq(empty.activeHeadId, null, 'createProject empty activeHeadId');

  loadIntoState({
    version: 1,
    headId: 'h',
    nodes: [
      { id: 'h', title: '', content: '', position: { x: 0, y: 0 } },
      { id: 'n', title: '', content: 'z', position: { x: 0, y: 1 } }
    ],
    edges: [{ id: 'e', source: 'h', target: 'n' }]
  });
  const st = getState();
  eq(st.version, 2, 'loadIntoState migrates to v2');
  eq(st.activeHeadId, 'h', 'loadIntoState sets activeHeadId');
}

// migrateProject + finalizeProject unit
{
  const raw = {
    version: 1,
    headId: 'h',
    nodes: [{ id: 'h', position: { x: 0, y: 0 } }],
    edges: []
  };
  const mid = migrateProject(raw);
  eq(mid.version, 2, 'migrateProject bumps version');
  eq(mid.activeHeadId, 'h', 'migrateProject sets activeHeadId');
  const fin = finalizeProject(mid);
  assert(fin.nodes.find(n => n.id === 'h').isHead, 'finalize ensures isHead');
}

// Invalid payloads throw
{
  let threw = false;
  try {
    loadProject({ version: 2 });
  } catch {
    threw = true;
  }
  assert(threw, 'missing nodes/edges throws');
}

if (failed > 0) {
  console.error(`\n${failed} FAILED`);
  process.exit(1);
}
console.log('\nALL PASSED');
