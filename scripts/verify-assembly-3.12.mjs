/**
 * Verification for ticket 3.12 — YAML always-visible structural selectors.
 * Exercises node.settings.yamlIsSequence via setYamlIsSequence + dual-path.
 * Run: node scripts/verify-assembly-3.12.mjs
 */
import { assemble } from '../src/model/assembler.js';
import {
  setState,
  setYamlIsSequence,
  getYamlIsSequence,
  toggleYamlIsSequence,
  getState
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

function projectYaml() {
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
        documentType: 'yaml',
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

// ── 1. Default mapping mode ────────────────────────────
{
  setState(projectYaml());
  eq(getYamlIsSequence('a'), false, 'default is mapping (not sequence)');
  eq(
    assemble(getState()),
    'items:\n  1\n  2',
    'Mapping mode: multi-line value block (3.10 dual-path)'
  );
}

// ── 2. setYamlIsSequence(true) → sequence dual-path ────
{
  setState(projectYaml());
  const next = setYamlIsSequence('a', true);
  eq(next, true, 'setYamlIsSequence returns true');
  eq(getYamlIsSequence('a'), true, 'getYamlIsSequence after set');
  eq(
    assemble(getState()),
    'items:\n  - 1\n  - 2',
    'Sequence mode enables dual-path leaf lines (3.9)'
  );
}

// ── 3. setYamlIsSequence(false) → mapping ──────────────
{
  setState(projectYaml());
  setYamlIsSequence('a', true);
  setYamlIsSequence('a', false);
  eq(getYamlIsSequence('a'), false, 'back to mapping');
  eq(
    assemble(getState()),
    'items:\n  1\n  2',
    'Mapping mode restores mapping dual-path'
  );
}

// ── 4. Right-click toggle shares source of truth ───────
{
  setState(projectYaml());
  toggleYamlIsSequence('a');
  eq(getYamlIsSequence('a'), true, 'toggle → sequence');
  toggleYamlIsSequence('a');
  eq(getYamlIsSequence('a'), false, 'toggle → mapping');
}

// ── 5. Missing node ────────────────────────────────────
{
  setState(projectYaml());
  eq(setYamlIsSequence('nope', true), null, 'missing node → null');
}

// ── 6. Plain/JSON head flags unused by YAML path smoke ─
{
  const plain = projectYaml();
  plain.nodes[0].documentType = 'plain';
  setState(plain);
  setYamlIsSequence('a', true);
  // Plain ignores yaml flag for emission
  eq(assemble(getState()), '1\n2', 'Plain Head ignores yaml structure flag');
}

console.log('\n' + (failed === 0 ? 'ALL PASSED' : `${failed} FAILED`));
process.exit(failed === 0 ? 0 : 1);
