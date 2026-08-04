/**
 * Verification for ticket 4.15 — Ctrl/Cmd+Enter while editing creates next connected node.
 * Run: node scripts/verify-assembly-4.15.mjs
 *
 * Seams:
 * - doCreateNextConnectedNode (placement + create+connect via doCreateAndConnectFromHandle)
 * - classifyEditKeydown / isModEnter (field-local chord; contenteditables stopPropagation)
 * - undo single-frame rollback, container nest + fit
 */
import {
  setState,
  getState,
  getSelectedIds,
  getEditing,
  getEditingField,
  doCreateNextConnectedNode,
  undo
} from '../src/state.js';
import { syncEdgeIdCounterFromProject } from '../src/model/edge.js';
import { syncIdCounterFromProject } from '../src/model/node.js';
import { DEFAULT_NODE_H } from '../src/model/hierarchy.js';
import {
  isModEnter,
  classifyEditKeydown
} from '../src/interaction/editKeys.js';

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
    collapsed: !!opts.collapsed,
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
    name: 'test-4.15',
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
// 1. Normal node: create below, edge current→new, body edit
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [
        node('h1', { isHead: true, position: { x: 0, y: 0 } }),
        node('a', { position: { x: 100, y: 200 }, height: 160 })
      ],
      edges: [{ id: 'e1', source: 'h1', target: 'a' }]
    })
  );
  const beforeCount = getState().nodes.length;
  const r = doCreateNextConnectedNode('a');
  assert(r.ok === true, 'normal: ok');
  assert(!!r.node?.id, 'normal: returns node');
  const p = getState();
  assert(p.nodes.length === beforeCount + 1, 'normal: one new node');
  assert(hasEdge(p, 'a', r.node.id), 'normal: edge a→new');
  assert(r.node.position.x === 100 || r.node.position.x % 20 === 0, 'normal: x aligned/snapped');
  assert(
    r.node.position.y >= 200 + 160,
    'normal: new node at or below current bottom'
  );
  assert(r.node.position.y > 200, 'normal: not stacked on top of current');
  assert(getSelectedIds().includes(r.node.id), 'normal: new node selected');
  assert(getEditing() === r.node.id, 'normal: editing new node');
  assert(getEditingField() === 'body', 'normal: edit field is body');
}

// ════════════════════════════════════════════════════════
// 2. Busy outgoing → refuse, graph unchanged
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('a'), node('b'), node('c')],
      edges: [{ id: 'e1', source: 'a', target: 'b' }]
    })
  );
  const snap = JSON.stringify(getState());
  const r = doCreateNextConnectedNode('a');
  assert(r.ok === false && /outgoing/i.test(r.reason || ''), 'busy out: refused with reason');
  assert(JSON.stringify(getState()) === snap, 'busy out: graph unchanged');
}

// ════════════════════════════════════════════════════════
// 3. Head bottom: content node under Head
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('h1', { isHead: true, position: { x: 40, y: 0 }, height: 58, collapsed: true })],
      edges: []
    })
  );
  const r = doCreateNextConnectedNode('h1');
  assert(r.ok === true, 'head: ok');
  assert(hasEdge(getState(), 'h1', r.node.id), 'head: h1→new');
  assert(r.node.position.y > 0, 'head: new node below head');
  assert(getEditing() === r.node.id && getEditingField() === 'body', 'head: body edit on new');
}

// ════════════════════════════════════════════════════════
// 4. Nested origin → same container + fit expands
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
  const r = doCreateNextConnectedNode('a');
  assert(r.ok === true, 'nested: create ok');
  const p = getState();
  const created = p.nodes.find(n => n.id === r.node.id);
  const parent = p.nodes.find(n => n.id === 'c1');
  assert(created.parentId === 'c1', 'nested: new node parentId = container');
  assert(parent.children.includes(created.id), 'nested: on container children list');
  assert(hasEdge(p, 'a', created.id), 'nested: edge a→new kept');
  assert(
    parent.height >= created.position.y + (created.height || DEFAULT_NODE_H) - parent.position.y,
    'nested: container height fits new child'
  );
}

// ════════════════════════════════════════════════════════
// 5. Free origin stays unparented
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('free', { position: { x: 0, y: 0 } })],
      edges: []
    })
  );
  const r = doCreateNextConnectedNode('free');
  assert(r.ok === true && !r.node.parentId, 'free origin: new node stays unparented');
}

// ════════════════════════════════════════════════════════
// 6. Undo removes new node + edge
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('a', { position: { x: 0, y: 0 } })],
      edges: []
    })
  );
  const beforeNodes = getState().nodes.map(n => n.id).sort().join(',');
  const r = doCreateNextConnectedNode('a');
  assert(r.ok === true, 'undo setup: create ok');
  assert(getState().nodes.length === 2 && getState().edges.length === 1, 'undo setup: graph grown');
  const undid = undo();
  assert(undid === true, 'undo: returns true');
  const p = getState();
  assert(p.nodes.map(n => n.id).sort().join(',') === beforeNodes, 'undo: nodes restored');
  assert(p.edges.length === 0, 'undo: edges restored');
}

// ════════════════════════════════════════════════════════
// 7. Missing node → refuse
// ════════════════════════════════════════════════════════
{
  load(baseProject({ nodes: [node('a')], edges: [] }));
  const r = doCreateNextConnectedNode('missing');
  assert(r.ok === false, 'missing: refused');
  assert(getState().nodes.length === 1, 'missing: no node created');
}

// ════════════════════════════════════════════════════════
// 8. Field-local key classification (contenteditable path)
//    Bare Enter must NOT create; Ctrl/Cmd+Enter must; Escape exits.
// ════════════════════════════════════════════════════════
{
  // Bare Enter → newline only (no create-next)
  const bare = classifyEditKeydown({ key: 'Enter', code: 'Enter' });
  assert(bare.type === 'none', 'bare Enter: no create-next action');
  assert(bare.preventDefault === false, 'bare Enter: do not preventDefault');

  // Ctrl+Enter (Windows/Linux)
  assert(isModEnter({ ctrlKey: true, key: 'Enter' }) === true, 'Ctrl+Enter: isModEnter');
  const ctrl = classifyEditKeydown({ ctrlKey: true, key: 'Enter', code: 'Enter' });
  assert(ctrl.type === 'create-next', 'Ctrl+Enter: create-next');
  assert(ctrl.preventDefault === true, 'Ctrl+Enter: preventDefault');

  // Cmd+Enter (macOS)
  assert(isModEnter({ metaKey: true, key: 'Enter' }) === true, 'Cmd+Enter: isModEnter');
  const cmd = classifyEditKeydown({ metaKey: true, key: 'Enter' });
  assert(cmd.type === 'create-next', 'Cmd+Enter: create-next');

  // keyCode 13 variant (older browsers / some embeds)
  assert(
    isModEnter({ ctrlKey: true, keyCode: 13 }) === true,
    'Ctrl+keyCode 13: isModEnter'
  );
  assert(
    classifyEditKeydown({ metaKey: true, which: 13 }).type === 'create-next',
    'Cmd+which 13: create-next'
  );

  // Numpad Enter with modifier
  assert(
    classifyEditKeydown({ ctrlKey: true, code: 'NumpadEnter' }).type === 'create-next',
    'Ctrl+NumpadEnter: create-next'
  );

  // Alt+Enter is not the v0.1 chord
  assert(isModEnter({ ctrlKey: true, altKey: true, key: 'Enter' }) === false, 'Alt+Ctrl+Enter: not chord');
  assert(
    classifyEditKeydown({ ctrlKey: true, altKey: true, key: 'Enter' }).type === 'none',
    'Alt+Ctrl+Enter: no create-next'
  );

  // No modifier → not create
  assert(isModEnter({ key: 'Enter' }) === false, 'Enter alone: not isModEnter');

  // Escape → stop-edit (same field path as create-next)
  const esc = classifyEditKeydown({ key: 'Escape' });
  assert(esc.type === 'stop-edit', 'Escape: stop-edit');
  assert(esc.preventDefault === true, 'Escape: preventDefault');

  // Unrelated chords stay none (document handlers own these when not editing)
  assert(classifyEditKeydown({ ctrlKey: true, key: 'd' }).type === 'none', 'Ctrl+D: not field create');
  assert(classifyEditKeydown({ ctrlKey: true, key: 'z' }).type === 'none', 'Ctrl+Z: not field create');
  assert(classifyEditKeydown({ key: 'Tab' }).type === 'none', 'Tab: not create/stop (DOM handles focus)');
}

// ════════════════════════════════════════════════════════
// 9. End-to-end of the edit key → state path (simulates main callback)
// ════════════════════════════════════════════════════════
{
  load(
    baseProject({
      nodes: [node('a', { position: { x: 50, y: 50 }, height: 160 })],
      edges: []
    })
  );
  // What applyEditable + onCreateNextConnected do after classifyEditKeydown says create-next
  const key = classifyEditKeydown({ ctrlKey: true, key: 'Enter' });
  assert(key.type === 'create-next', 'e2e: key classifies as create-next');
  const r = doCreateNextConnectedNode('a');
  assert(r.ok === true, 'e2e: state create ok');
  assert(hasEdge(getState(), 'a', r.node.id), 'e2e: edge a→new');
  assert(getEditing() === r.node.id, 'e2e: editing moves to new node');
  assert(getEditingField() === 'body', 'e2e: body field for continued typing');
}

// ════════════════════════════════════════════════════════
console.log(failed === 0 ? '\nAll 4.15 checks passed.' : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
