/**
 * Verification for ticket 4.5 — visual polish: Head vs container vs normal states.
 * Class matrix only (no browser CSS). Run: node scripts/verify-assembly-4.5.mjs
 */
import { getReachableNodes, isNodeInactiveStyle } from '../src/model/assembler.js';
import { getNodeVisualClasses } from '../src/view/nodeView.js';

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

function has(classes, name) {
  return classes.includes(name);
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
    title: opts.title ?? id,
    content: opts.content ?? '',
    position: opts.position || { x: 0, y: 0 },
    width: 320,
    height: 160,
    collapsed: !!opts.collapsed,
    isHead: !!opts.isHead,
    documentType: opts.documentType || 'plain',
    isContainer: !!opts.isContainer,
    parentId: opts.parentId ?? null,
    children: opts.children || [],
    applyIndentation: opts.applyIndentation !== false,
    settings: opts.settings || {}
  };
}

// Mixed graph: active Head, non-active Head, active normal, orphan, containers
const project = baseProject({
  nodes: [
    node('h1', { isHead: true, title: 'Active' }),
    node('h2', { isHead: true, title: 'Other file' }),
    node('a', { title: 'on path' }),
    node('orphan', { title: 'off path' }),
    node('c1', {
      isContainer: true,
      title: 'group',
      children: ['kid']
    }),
    node('kid', { parentId: 'c1', title: 'child' }),
    node('fh', {
      isHead: true,
      isContainer: true,
      collapsed: true,
      title: 'file head',
      children: []
    }),
    node('hc', {
      isHead: true,
      isContainer: true,
      title: 'active head container',
      children: []
    })
  ],
  edges: [
    { id: 'e1', source: 'h1', target: 'a' },
    { id: 'e2', source: 'a', target: 'c1' },
    { id: 'e3', source: 'c1', target: 'kid' }
  ],
  activeHeadId: 'h1',
  openTabIds: ['h1', 'h2', 'fh']
});

// Make h1 a head-container scenario separately via second fixture for active-head container
const reachable = getReachableNodes(project);

assert(reachable.has('h1'), 'active head reachable');
assert(reachable.has('a'), 'path node reachable');
assert(reachable.has('c1'), 'container on path reachable');
assert(reachable.has('kid'), 'connected child reachable');
assert(!reachable.has('orphan'), 'orphan not reachable');
assert(!reachable.has('h2'), 'other head not reachable from active');

// ── A. Active Head ──
{
  const h1 = project.nodes.find(n => n.id === 'h1');
  const cls = getNodeVisualClasses(project, h1, null, reachable, null);
  assert(has(cls, 'head') && has(cls, 'active-head'), 'A: active Head has head+active-head');
  assert(has(cls, 'active'), 'A: active Head has active (path)');
  assert(!has(cls, 'inactive'), 'A: active Head not inactive');
  assert(!has(cls, 'normal-container'), 'A: plain Head not normal-container');
}

// ── B. Non-active Head ──
{
  const h2 = project.nodes.find(n => n.id === 'h2');
  const cls = getNodeVisualClasses(project, h2, null, reachable, null);
  assert(has(cls, 'head') && !has(cls, 'active-head'), 'B: non-active Head has head only');
  assert(!has(cls, 'active'), 'B: non-active Head not on active path');
  assert(!has(cls, 'inactive'), 'B: non-active Head never inactive (full opacity)');
  assert(!isNodeInactiveStyle(h2, reachable), 'B: isNodeInactiveStyle false for Heads');
}

// ── C. Active normal node ──
{
  const a = project.nodes.find(n => n.id === 'a');
  const cls = getNodeVisualClasses(project, a, null, reachable, null);
  assert(has(cls, 'active') && !has(cls, 'head'), 'C: active normal has active, not head');
  assert(!has(cls, 'inactive'), 'C: active normal not inactive');
}

// ── D. Inactive / non-reachable ──
{
  const o = project.nodes.find(n => n.id === 'orphan');
  const cls = getNodeVisualClasses(project, o, null, reachable, null);
  assert(has(cls, 'inactive') && !has(cls, 'active'), 'D: orphan inactive');
  assert(isNodeInactiveStyle(o, reachable), 'D: isNodeInactiveStyle true for orphan');
}

// ── E. Normal container (expanded / collapsed) ──
{
  const c1 = project.nodes.find(n => n.id === 'c1');
  const cls = getNodeVisualClasses(project, c1, null, reachable, null);
  assert(
    has(cls, 'container-node') &&
      has(cls, 'normal-container') &&
      has(cls, 'container-expanded') &&
      has(cls, 'has-children') &&
      has(cls, 'active'),
    'E: normal container expanded on path'
  );
  assert(!has(cls, 'head-container'), 'E: not head-container');

  c1.collapsed = true;
  const clsCol = getNodeVisualClasses(project, c1, null, reachable, null);
  assert(
    has(clsCol, 'container-collapsed') && !has(clsCol, 'container-expanded'),
    'E: collapsed normal container'
  );
  c1.collapsed = false;
}

// ── File Head label path (collapsed Head-container) ──
{
  const fh = project.nodes.find(n => n.id === 'fh');
  const cls = getNodeVisualClasses(project, fh, null, reachable, null);
  assert(
    has(cls, 'head') &&
      has(cls, 'head-container') &&
      has(cls, 'container-collapsed') &&
      !has(cls, 'active-head') &&
      !has(cls, 'inactive'),
    'File Head: collapsed head-container, findable, not active'
  );
}

// ── F. Multi-select coexists with active path ──
{
  const a = project.nodes.find(n => n.id === 'a');
  const cls = getNodeVisualClasses(project, a, ['a', 'orphan'], reachable, null);
  assert(has(cls, 'selected') && has(cls, 'active'), 'F: selected + active both present');

  const o = project.nodes.find(n => n.id === 'orphan');
  const clsO = getNodeVisualClasses(project, o, new Set(['a', 'orphan']), reachable, null);
  assert(has(clsO, 'selected') && has(clsO, 'inactive'), 'F: selected + inactive both present');

  const h1 = project.nodes.find(n => n.id === 'h1');
  const clsH = getNodeVisualClasses(project, h1, 'h1', reachable, 'h1');
  assert(
    has(clsH, 'selected') && has(clsH, 'editing') && has(clsH, 'active-head'),
    'F: active Head can be selected + editing'
  );
}

// ── Active Head-container (expanded) ──
{
  const p = baseProject({
    activeHeadId: 'hc',
    openTabIds: ['hc'],
    nodes: [
      node('hc', {
        isHead: true,
        isContainer: true,
        children: ['x']
      }),
      node('x', { parentId: 'hc' })
    ],
    edges: [{ id: 'e', source: 'hc', target: 'x' }]
  });
  const r = getReachableNodes(p);
  const hc = p.nodes.find(n => n.id === 'hc');
  const cls = getNodeVisualClasses(p, hc, null, r, null);
  assert(
    has(cls, 'head') &&
      has(cls, 'active-head') &&
      has(cls, 'head-container') &&
      has(cls, 'container-expanded') &&
      has(cls, 'active') &&
      !has(cls, 'normal-container'),
    'Active Head-container: head+active-head+head-container+expanded+active'
  );
}

if (failed > 0) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log('\nAll 4.5 visual class matrix checks passed.');
