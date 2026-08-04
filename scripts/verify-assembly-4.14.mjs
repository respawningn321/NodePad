/**
 * Verification for ticket 4.14 — Shift-release connection on empty creates + connects.
 * Run: node scripts/verify-assembly-4.14.mjs
 *
 * Seams: doCreateAndConnectFromHandle, tryConnect (existing-node connect stays separate),
 * undo single-frame rollback.
 */
import {
  setState,
  getState,
  getSelectedIds,
  getEditing,
  getEditingField,
  doCreateAndConnectFromHandle,
  tryConnect,
  undo
} from '../src/state.js';
import { syncEdgeIdCounterFromProject } from '../src/model/edge.js';
import { syncIdCounterFromProject } from '../src/model/node.js';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

function node(id, opts = {}) {
  return {
    id,
    title: opts.title ?? id,
    content: opts.content ?? '',
    position: opts.position || { x: 0, y: 0 },
    width: opts.width ?? 320,
    height: opts.height ?? 160,
    collapsed: false,
    isHead: !!opts.isHead,
    documentType: 'plain',
    isContainer: !!opts.isContainer,
    parentId: opts.parentId ?? null,
    children: opts.children || [],
    applyIndentation: true,
    settings: {}
  };
}

function baseProject(overrides = {}) {
  return {
    version: 2,
    name: 'test-4.14',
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

function hasEdge(project, source, target) {
  return project.edges.some(e => e.source === source && e.target === target);
}

function load(p) {
  setState(p);
  syncIdCounterFromProject(getState());
  syncEdgeIdCounterFromProject(getState());
}

// ════════════════════════════════════════════════════════
// 1. Bottom handle: from → new at position
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [
        node('h1', { isHead: true, position: { x: 0, y: 0 } }),
        node('a', { position: { x: 100, y: 200 } })
      ],
      edges: [{ id: 'e1', source: 'h1', target: 'a' }]
    })
  );
  const beforeCount = getState().nodes.length;
  const r = doCreateAndConnectFromHandle('a', 'bottom', 140, 420);
  assert(r.ok === true, 'bottom: ok');
  assert(!!r.node?.id, 'bottom: returns node');
  const p = getState();
  assert(p.nodes.length === beforeCount + 1, 'bottom: one new node');
  assert(hasEdge(p, 'a', r.node.id), 'bottom: edge a→new');
  assert(r.node.position.x === 140 || r.node.position.x % 20 === 0, 'bottom: snapped x');
  assert(getSelectedIds().includes(r.node.id), 'bottom: new node selected');
  assert(getEditing() === r.node.id, 'bottom: editing new node');
  assert(getEditingField() === 'body', 'bottom: edit field is body');
}

// ════════════════════════════════════════════════════════
// 2. Top handle: new → from
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [
        node('h1', { isHead: true }),
        node('b', { position: { x: 100, y: 300 } })
      ],
      edges: []
    })
  );
  const r = doCreateAndConnectFromHandle('b', 'top', 100, 80);
  assert(r.ok === true, 'top: ok');
  const p = getState();
  assert(hasEdge(p, r.node.id, 'b'), 'top: edge new→b');
  assert(!hasEdge(p, 'b', r.node.id), 'top: not b→new');
}

// ════════════════════════════════════════════════════════
// 3. Head bottom works; Head as top-target refused
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('h1', { isHead: true, position: { x: 0, y: 0 } })],
      edges: []
    })
  );
  const rBottom = doCreateAndConnectFromHandle('h1', 'bottom', 40, 200);
  assert(rBottom.ok === true, 'head bottom: ok');
  assert(hasEdge(getState(), 'h1', rBottom.node.id), 'head bottom: h1→new');

  load(
    baseProject({
      nodes: [node('h1', { isHead: true })],
      edges: []
    })
  );
  const rTop = doCreateAndConnectFromHandle('h1', 'top', 40, -100);
  assert(rTop.ok === false && /Head/i.test(rTop.reason || ''), 'head top: refused');
  assert(getState().nodes.length === 1, 'head top: no node created');
  assert(getState().edges.length === 0, 'head top: no edge');
}

// ════════════════════════════════════════════════════════
// 4. Origin already has out / in → refuse, graph unchanged
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('a'), node('b'), node('c')],
      edges: [{ id: 'e1', source: 'a', target: 'b' }]
    })
  );
  const snap = JSON.stringify(getState());
  const r = doCreateAndConnectFromHandle('a', 'bottom', 0, 400);
  assert(r.ok === false && /outgoing/i.test(r.reason || ''), 'busy out: refused');
  assert(JSON.stringify(getState()) === snap, 'busy out: graph unchanged');

  load(
    baseProject({
      nodes: [node('a'), node('b')],
      edges: [{ id: 'e1', source: 'a', target: 'b' }]
    })
  );
  const snap2 = JSON.stringify(getState());
  const r2 = doCreateAndConnectFromHandle('b', 'top', 0, 0);
  assert(r2.ok === false && /incoming/i.test(r2.reason || ''), 'busy in: refused');
  assert(JSON.stringify(getState()) === snap2, 'busy in: graph unchanged');
}

// ════════════════════════════════════════════════════════
// 5. Undo removes new node + edge
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('a', { position: { x: 0, y: 0 } })],
      edges: []
    })
  );
  const beforeNodes = getState().nodes.map(n => n.id).sort().join(',');
  const r = doCreateAndConnectFromHandle('a', 'bottom', 0, 200);
  assert(r.ok === true, 'undo setup: create ok');
  assert(getState().nodes.length === 2 && getState().edges.length === 1, 'undo setup: graph grown');
  const undid = undo();
  assert(undid === true, 'undo: returns true');
  const p = getState();
  assert(p.nodes.map(n => n.id).sort().join(',') === beforeNodes, 'undo: nodes restored');
  assert(p.edges.length === 0, 'undo: edges restored');
}

// ════════════════════════════════════════════════════════
// 6. tryConnect to existing node still works (no create path)
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('a'), node('b')],
      edges: []
    })
  );
  const r = tryConnect('a', 'b');
  assert(r.ok === true, 'tryConnect: ok');
  assert(getState().nodes.length === 2, 'tryConnect: no extra node');
  assert(hasEdge(getState(), 'a', 'b'), 'tryConnect: a→b');
}

// ════════════════════════════════════════════════════════
// 7. Nested origin → new node joins same container + fit expands
// ════════════════════════════════════════════════════════
{
  const container = node('c1', {
    isContainer: true,
    position: { x: 0, y: 0 },
    width: 400,
    height: 300,
    children: ['a']
  });
  const child = node('a', {
    parentId: 'c1',
    position: { x: 40, y: 120 },
    width: 320,
    height: 160
  });
  load(
    baseProject({
      nodes: [node('h1', { isHead: true }), container, child],
      edges: [{ id: 'e1', source: 'h1', target: 'c1' }]
    })
  );
  // Drop well below the child so the container must grow
  const r = doCreateAndConnectFromHandle('a', 'bottom', 40, 500);
  assert(r.ok === true, 'nested: create ok');
  const p = getState();
  const created = p.nodes.find(n => n.id === r.node.id);
  const parent = p.nodes.find(n => n.id === 'c1');
  assert(created.parentId === 'c1', 'nested: new node parentId = container');
  assert(parent.children.includes(created.id), 'nested: on container children list');
  assert(hasEdge(p, 'a', created.id), 'nested: edge a→new kept');
  assert(
    parent.height >= created.position.y + (created.height || 160) - parent.position.y,
    'nested: container height fits new child'
  );
  // Free origin still does not nest
  load(
    baseProject({
      nodes: [node('free', { position: { x: 0, y: 0 } })],
      edges: []
    })
  );
  const r2 = doCreateAndConnectFromHandle('free', 'bottom', 0, 200);
  assert(r2.ok === true && !r2.node.parentId, 'free origin: new node stays unparented');
}

// ════════════════════════════════════════════════════════
console.log(failed === 0 ? '\nAll 4.14 checks passed.' : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
