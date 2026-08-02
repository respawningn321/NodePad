/**
 * Verification for ticket 3.11 — JSON always-visible structural selectors.
 * Exercises the same source of truth the on-node selector wires to
 * (node.settings.jsonIsArray via setJsonIsArray) and dual-path assembly.
 * Run: node scripts/verify-assembly-3.11.mjs
 */
import { assemble } from '../src/model/assembler.js';
import {
  setState,
  getState,
  setJsonIsArray,
  getJsonIsArray,
  toggleJsonIsArray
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

function projectJson() {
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
        title: 'Config',
        content: '',
        position: { x: 0, y: 0 },
        width: 280,
        height: 120,
        collapsed: false,
        isHead: true,
        documentType: 'json',
        isContainer: false,
        parentId: null,
        children: [],
        applyIndentation: true,
        settings: {}
      },
      {
        id: 'a',
        title: 'items',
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

// ── 1. Default object mode (jsonIsArray false) ─────────
{
  setState(projectJson());
  eq(getJsonIsArray('a'), false, 'default is object (not array)');
  eq(
    assemble(projectJson()),
    '{\n  "items": 1,\n  2\n}',
    'Object mode: multi-line value smart commas + indent (3.8 dual-path)'
  );
}

// ── 2. setJsonIsArray(true) → array dual-path ──────────
{
  setState(projectJson());
  const next = setJsonIsArray('a', true);
  eq(next, true, 'setJsonIsArray returns true');
  eq(getJsonIsArray('a'), true, 'getJsonIsArray after set');
  eq(
    assemble(getState()),
    '{\n  "items": [\n    1,\n    2\n  ]\n}',
    'Array mode enables dual-path leaf lines (3.7)'
  );
}

// ── 3. setJsonIsArray(false) → object dual-path ────────
{
  setState(projectJson());
  setJsonIsArray('a', true);
  setJsonIsArray('a', false);
  eq(getJsonIsArray('a'), false, 'back to object');
  eq(
    assemble(getState()),
    '{\n  "items": 1,\n  2\n}',
    'Object mode restores object dual-path'
  );
}

// ── 4. Right-click toggle still shares source of truth ─
{
  setState(projectJson());
  eq(getJsonIsArray('a'), false, 'start object');
  toggleJsonIsArray('a');
  eq(getJsonIsArray('a'), true, 'toggle → array (right-click path)');
  toggleJsonIsArray('a');
  eq(getJsonIsArray('a'), false, 'toggle → object');
}

// ── 5. Missing node is null ────────────────────────────
{
  setState(projectJson());
  eq(setJsonIsArray('nope', true), null, 'missing node → null');
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
