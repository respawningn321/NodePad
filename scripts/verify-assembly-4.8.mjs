/**
 * Verification for ticket 4.8 — container auto-resize vs manual handle.
 * Run: node scripts/verify-assembly-4.8.mjs
 *
 * Seams: fitContainerToChildren (auto shrink/grow vs manual grow-only),
 * ensureHierarchyFields / normalize+serialize (persist manualSize),
 * state doResizeNode + doResetNodeSize.
 */
import {
  fitContainerToChildren,
  fitContainerAndAncestors,
  ensureHierarchyFields,
  attachChild,
  removeFromContainer,
  CONTAINER_MIN_W,
  CONTAINER_MIN_H,
  CONTAINER_PAD,
  CONTAINER_WELL_LABEL_H,
  CONTAINER_WELL_MIN_H,
  DEFAULT_NODE_W,
  DEFAULT_NODE_H,
  getContentBandHeight
} from '../src/model/hierarchy.js';
import {
  serializeProject,
  loadProject,
  createProject
} from '../src/model/project.js';
import {
  setState,
  getState,
  doResizeNode,
  doResetNodeSize,
  beginGesture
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

function node(id, opts = {}) {
  return {
    id,
    title: opts.title ?? id,
    content: opts.content ?? '',
    position: opts.position || { x: 0, y: 0 },
    width: opts.width ?? DEFAULT_NODE_W,
    height: opts.height ?? DEFAULT_NODE_H,
    collapsed: false,
    isHead: !!opts.isHead,
    documentType: 'plain',
    isContainer: !!opts.isContainer,
    parentId: opts.parentId ?? null,
    children: opts.children || [],
    applyIndentation: true,
    manualSize: opts.manualSize === true,
    settings: {}
  };
}

function projectWith(nodes, edges = []) {
  return {
    version: 2,
    name: '4.8',
    activeHeadId: null,
    openTabIds: [],
    showTitlesInCodeView: false,
    codeSpacing: 'double',
    codeViewOpen: true,
    nodes,
    edges,
    viewport: { x: 0, y: 0, zoom: 1 }
  };
}

function tightHeight(container, childBottomY) {
  const band = getContentBandHeight(container, !!container.isHead);
  const minH = band + CONTAINER_WELL_LABEL_H + CONTAINER_WELL_MIN_H;
  return Math.max(minH, childBottomY - container.position.y + CONTAINER_PAD);
}

// ─── ensureHierarchyFields defaults ────────────────────────────────────────

{
  const n = { id: 'x' };
  ensureHierarchyFields(n);
  eq(n.manualSize, false, 'ensureHierarchyFields defaults manualSize false');
  const m = { id: 'y', manualSize: true };
  ensureHierarchyFields(m);
  eq(m.manualSize, true, 'ensureHierarchyFields preserves manualSize true');
}

// ─── Auto: grow to fit children ────────────────────────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: ['A'],
    position: { x: 0, y: 0 },
    width: CONTAINER_MIN_W,
    height: CONTAINER_MIN_H
  });
  const a = node('A', {
    parentId: 'C',
    position: { x: 20, y: 150 },
    width: 320,
    height: 160
  });
  const p = projectWith([c, a]);
  fitContainerToChildren(p, 'C');
  const neededW = a.position.x + a.width + CONTAINER_PAD - c.position.x;
  const neededH = tightHeight(c, a.position.y + a.height);
  assert(c.width >= neededW, 'auto grow width to fit child');
  assert(c.height >= neededH, 'auto grow height to fit child');
  assert(!c.manualSize, 'auto fit does not set manualSize');
}

// ─── Auto: shrink when children leave / move in ────────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: ['A'],
    position: { x: 0, y: 0 },
    // Oversized as if previously grew for a far child
    width: 800,
    height: 700,
    manualSize: false
  });
  const a = node('A', {
    parentId: 'C',
    position: { x: 20, y: 150 },
    width: 200,
    height: 100
  });
  const p = projectWith([c, a]);
  fitContainerToChildren(p, 'C');
  const neededW = a.position.x + a.width + CONTAINER_PAD - c.position.x;
  const neededH = tightHeight(c, a.position.y + a.height);
  eq(c.width, Math.max(CONTAINER_MIN_W, neededW), 'auto shrinks width to tight fit');
  eq(c.height, neededH, 'auto shrinks height to tight fit');
}

// ─── Auto: empty container shrinks to minimum frame ────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: [],
    position: { x: 0, y: 0 },
    width: 900,
    height: 800,
    manualSize: false
  });
  const p = projectWith([c]);
  fitContainerToChildren(p, 'C');
  const band = getContentBandHeight(c, false);
  const minH = band + CONTAINER_WELL_LABEL_H + CONTAINER_WELL_MIN_H;
  eq(c.width, CONTAINER_MIN_W, 'auto empty → min width');
  eq(c.height, minH, 'auto empty → min height frame');
}

// ─── Manual: does not shrink below user size ───────────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: ['A'],
    position: { x: 0, y: 0 },
    width: 800,
    height: 700,
    manualSize: true
  });
  const a = node('A', {
    parentId: 'C',
    position: { x: 20, y: 150 },
    width: 200,
    height: 100
  });
  const p = projectWith([c, a]);
  fitContainerToChildren(p, 'C');
  eq(c.width, 800, 'manual keeps oversized width');
  eq(c.height, 700, 'manual keeps oversized height');
}

// ─── Manual: still grows when children overflow ────────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: ['A'],
    position: { x: 0, y: 0 },
    width: 300,
    height: 250,
    manualSize: true
  });
  const a = node('A', {
    parentId: 'C',
    position: { x: 20, y: 150 },
    width: 400,
    height: 300
  });
  const p = projectWith([c, a]);
  fitContainerToChildren(p, 'C');
  const neededW = a.position.x + a.width + CONTAINER_PAD - c.position.x;
  const neededH = tightHeight(c, a.position.y + a.height);
  assert(c.width >= neededW, 'manual still grows width for overflow');
  assert(c.height >= neededH, 'manual still grows height for overflow');
  assert(c.width >= 300, 'manual grow never goes below prior width');
  assert(c.height >= 250, 'manual grow never goes below prior height');
}

// ─── Manual empty: keeps user size ─────────────────────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: [],
    position: { x: 0, y: 0 },
    width: 640,
    height: 480,
    manualSize: true
  });
  const p = projectWith([c]);
  fitContainerToChildren(p, 'C');
  eq(c.width, 640, 'manual empty keeps width');
  eq(c.height, 480, 'manual empty keeps height');
}

// ─── Head-container same policy ────────────────────────────────────────────

{
  const h = node('H', {
    isHead: true,
    isContainer: true,
    children: ['A'],
    position: { x: 0, y: 0 },
    width: 900,
    height: 800,
    manualSize: false
  });
  const a = node('A', {
    parentId: 'H',
    position: { x: 20, y: 250 },
    width: 200,
    height: 80
  });
  const p = projectWith([h, a]);
  fitContainerToChildren(p, 'H');
  const neededW = a.position.x + a.width + CONTAINER_PAD - h.position.x;
  assert(
    h.width === Math.max(CONTAINER_MIN_W, neededW),
    'Head-container auto shrinks width'
  );
  assert(h.height < 800, 'Head-container auto shrinks height from oversized');

  h.width = 900;
  h.height = 800;
  h.manualSize = true;
  // child still small — must not shrink
  fitContainerToChildren(p, 'H');
  eq(h.width, 900, 'Head-container manual keeps width');
  eq(h.height, 800, 'Head-container manual keeps height');
}

// ─── doResizeNode sets manualSize on containers ────────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: [],
    position: { x: 100, y: 100 },
    width: CONTAINER_MIN_W,
    height: CONTAINER_MIN_H,
    manualSize: false
  });
  setState(projectWith([c]));
  beginGesture();
  doResizeNode('C', 500, 400);
  const st = getState().nodes.find(n => n.id === 'C');
  eq(st.manualSize, true, 'resize handle sets manualSize on container');
  assert(st.width >= 500 - 5, 'resize applies width'); // allow fit grow
  assert(st.height >= 400 - 5, 'resize applies height');
}

// ─── Free nodes: resize does not invent container manual policy ────────────

{
  const n = node('N', {
    position: { x: 0, y: 0 },
    width: 320,
    height: 160,
    isContainer: false
  });
  setState(projectWith([n]));
  doResizeNode('N', 400, 200);
  const st = getState().nodes.find(x => x.id === 'N');
  // free nodes may leave manualSize false/undefined; must not become container
  assert(!st.isContainer, 'free node stays non-container after resize');
  eq(st.width, 400, 'free node resize width');
  eq(st.height, 200, 'free node resize height');
}

// ─── doResetNodeSize clears manual and re-fits ─────────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: ['A'],
    position: { x: 0, y: 0 },
    width: 900,
    height: 800,
    manualSize: true
  });
  const a = node('A', {
    parentId: 'C',
    position: { x: 20, y: 150 },
    width: 200,
    height: 100
  });
  setState(projectWith([c, a]));
  doResetNodeSize('C');
  const st = getState().nodes.find(n => n.id === 'C');
  eq(st.manualSize, false, 'Reset size clears manualSize');
  const neededW = a.position.x + a.width + CONTAINER_PAD - st.position.x;
  const neededH = tightHeight(st, a.position.y + a.height);
  eq(st.width, Math.max(CONTAINER_MIN_W, neededW), 'Reset re-fits width (auto)');
  eq(st.height, neededH, 'Reset re-fits height (auto)');
}

// ─── Save/load persists manualSize ─────────────────────────────────────────

{
  const p = createProject();
  p.nodes.push(
    node('C', {
      isContainer: true,
      children: [],
      width: 640,
      height: 480,
      manualSize: true
    }),
    node('D', {
      isContainer: true,
      children: [],
      width: 300,
      height: 200,
      manualSize: false
    })
  );
  const json = serializeProject(p);
  assert(json.includes('"manualSize": true'), 'serialize emits manualSize true');
  const loaded = loadProject(json);
  const c = loaded.nodes.find(n => n.id === 'C');
  const d = loaded.nodes.find(n => n.id === 'D');
  eq(c.manualSize, true, 'load restores manualSize true');
  eq(d.manualSize, false, 'load restores manualSize false');
}

// ─── remove child triggers auto shrink of parent ───────────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: ['A', 'B'],
    position: { x: 0, y: 0 },
    width: CONTAINER_MIN_W,
    height: CONTAINER_MIN_H,
    manualSize: false
  });
  const a = node('A', {
    parentId: 'C',
    position: { x: 20, y: 150 },
    width: 200,
    height: 80
  });
  // Far child forces large frame
  const b = node('B', {
    parentId: 'C',
    position: { x: 20, y: 500 },
    width: 200,
    height: 80
  });
  const p = projectWith([c, a, b]);
  fitContainerToChildren(p, 'C');
  const tall = c.height;
  assert(tall > 400, 'setup: tall with far child');
  removeFromContainer(p, 'B');
  // removeFromContainer refits parent
  assert(c.height < tall, 'auto parent shrinks after child removed');
  eq(c.children.length, 1, 'only A remains');
}

// ─── attach child under manual still grows if needed ───────────────────────

{
  const c = node('C', {
    isContainer: true,
    children: [],
    position: { x: 0, y: 0 },
    width: 320,
    height: 220,
    manualSize: true
  });
  const a = node('A', {
    position: { x: 20, y: 150 },
    width: 400,
    height: 200
  });
  const p = projectWith([c, a]);
  attachChild(p, 'C', 'A', { rewireEdges: false, fit: true });
  assert(c.manualSize === true, 'attach preserves manualSize');
  assert(
    c.width >= a.position.x + a.width + CONTAINER_PAD - c.position.x,
    'manual container grows on attach overflow'
  );
}

console.log(failed === 0 ? '\nAll 4.8 checks passed.' : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
