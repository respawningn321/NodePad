/**
 * Verification for ticket 4.4 — JSON/YAML validation indicators.
 * Run: node scripts/verify-assembly-4.4.mjs
 */
import {
  validateAssembledOutput,
  validateJson,
  validateYamlLite
} from '../src/model/validateOutput.js';
import { assemble } from '../src/model/assembler.js';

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

// ════════════════════════════════════════════════════════
// JSON validation
// ════════════════════════════════════════════════════════
{
  const ok = validateJson('{"a":1}');
  assert(ok.ok === true, 'valid JSON ok');
  eq(ok.label, 'Valid JSON', 'valid JSON label');
  eq(ok.kind, 'json', 'valid JSON kind');

  const bad = validateJson('{a:1}');
  assert(bad.ok === false, 'invalid JSON not ok');
  eq(bad.label, 'Invalid JSON', 'invalid JSON label');
  assert(!!bad.detail, 'invalid JSON has detail');

  const trailing = validateJson('{"a":1,}');
  // JSON.parse rejects trailing commas in standard JSON
  assert(trailing.ok === false, 'trailing comma is invalid JSON');
}

// ════════════════════════════════════════════════════════
// YAML lite validation
// ════════════════════════════════════════════════════════
{
  const ok = validateYamlLite('name: Ada\nage: 30');
  assert(ok.ok === true, 'valid YAML mapping ok');
  eq(ok.label, 'Valid YAML', 'valid YAML label');

  const seq = validateYamlLite('items:\n  - a\n  - b');
  assert(seq.ok === true, 'valid YAML sequence ok');

  const empty = validateYamlLite('meta: {}');
  assert(empty.ok === true, 'empty mapping YAML ok');

  const tabs = validateYamlLite('name:\tok');
  assert(tabs.ok === false, 'tabs invalid in YAML');
  assert(tabs.detail && tabs.detail.includes('tab'), 'tab detail message');

  const unclosed = validateYamlLite('name: "Ada');
  assert(unclosed.ok === false, 'unclosed quote invalid YAML');
}

// ════════════════════════════════════════════════════════
// validateAssembledOutput by document type
// ════════════════════════════════════════════════════════
{
  const plain = validateAssembledOutput('{not json}', 'plain');
  eq(plain.kind, 'none', 'plain: no JSON/YAML validation');
  eq(plain.label, '', 'plain: empty label (hide badge)');

  const md = validateAssembledOutput('{not json}', 'markdown');
  eq(md.kind, 'none', 'markdown: no JSON/YAML validation');

  const jsonOk = validateAssembledOutput('{\n  "a": 1\n}', 'json');
  assert(jsonOk.ok && jsonOk.kind === 'json', 'json type validates as JSON');

  const jsonBad = validateAssembledOutput('not-json', 'json');
  assert(!jsonBad.ok && jsonBad.kind === 'json', 'json type flags invalid');

  const yamlOk = validateAssembledOutput('a: 1\nb: 2', 'yaml');
  assert(yamlOk.ok && yamlOk.kind === 'yaml', 'yaml type validates as YAML');

  const yml = validateAssembledOutput('a: 1', 'yml');
  assert(yml.kind === 'yaml', 'yml aliases yaml');
}

// ════════════════════════════════════════════════════════
// Live path: assemble → validate (JSON)
// ════════════════════════════════════════════════════════
{
  const good = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', { title: 'name', content: '"Ada"' })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(good);
  const v = validateAssembledOutput(out, 'json');
  assert(v.ok, 'assembled valid JSON graph → Valid JSON');
  // Ensure parseable
  JSON.parse(out);
}

{
  // Free-form bare word is valid for our "JSON-like" emission but may fail parse
  const free = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'json' }),
      node('a', { title: 'name', content: 'Ada' }) // unquoted string
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(free);
  const v = validateAssembledOutput(out, 'json');
  // {"name": Ada} is invalid JSON — indicator should flag it
  assert(!v.ok, 'unquoted free-form value → Invalid JSON indicator');
}

{
  const yamlP = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'yaml' }),
      node('a', { title: 'name', content: 'Ada' })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(yamlP);
  const v = validateAssembledOutput(out, 'yaml');
  assert(v.ok, 'assembled YAML graph → Valid YAML');
}

{
  // Plain head must never surface JSON errors even if body looks like JSON junk
  const plain = baseProject({
    nodes: [
      node('h1', { isHead: true, documentType: 'plain' }),
      node('a', { content: '{ broken' })
    ],
    edges: [{ id: 'e1', source: 'h1', target: 'a' }]
  });
  const out = assemble(plain);
  const v = validateAssembledOutput(out, 'plain');
  eq(v.kind, 'none', 'plain Head never shows JSON/YAML errors');
  assert(v.ok, 'plain result is ok/neutral');
}

// Empty assembled still ok for json/yaml (no alarm)
{
  const empty = validateAssembledOutput('', 'json');
  assert(empty.ok && empty.kind === 'json', 'empty JSON output is neutral-ok');
}

if (failed > 0) {
  console.error(`\n${failed} FAILED`);
  process.exit(1);
}
console.log('\nALL PASSED');
