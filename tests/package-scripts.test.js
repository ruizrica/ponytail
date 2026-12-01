#!/usr/bin/env node

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

test('root npm test covers bundled subprojects', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

  assert.match(packageJson.scripts.test, /npm test --prefix pi-extension/);
  assert.match(packageJson.scripts.test, /npm test --prefix ponytail-mcp/);
});

test('CI installs MCP dependencies before root npm test', () => {
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'test.yml'), 'utf8');

  assert.match(workflow, /npm install --prefix ponytail-mcp/);
  assert.ok(
    workflow.indexOf('npm install --prefix ponytail-mcp') < workflow.indexOf('npm test'),
    'MCP dependencies must be installed before the root test command runs',
  );
});

test('root npm test runs the benchmark regression guards', () => {
  // benchmarks/loc.test.js and benchmarks/correctness.test.js existed but no
  // command invoked them: loc.js (the headline metric) and the #65 gate fixes
  // could regress with CI fully green. Wiring them in is only durable if it is
  // asserted here, or the next edit to this line silently unwires them again.
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(packageJson.scripts.test, /benchmarks\/loc\.test\.js/, 'loc.js guard must run');
  assert.match(packageJson.scripts.test, /benchmarks\/correctness\.test\.js/, 'correctness gate guard must run');
});

test('CI runs the agentic instrument self-test', () => {
  // 24 offline checks (good ref -> correct+safe, bad ref -> caught on its axis).
  // The harness is the source of the published safety numbers; without this step
  // in CI the selftest is one more guard no command runs.
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'test.yml'), 'utf8');
  assert.match(workflow, /benchmarks\/agentic\/run\.py --selftest/, 'agentic selftest must run in CI');
  assert.ok(
    workflow.indexOf('benchmarks/agentic/run.py --selftest') < workflow.indexOf('npm test'),
    'instruments must be verified before the suite',
  );
});

test('CI runs the completeness gate offline selftest', () => {
  // complete.py is what stops "you wrote less because you did less" from winning the
  // LOC metric. Its gate-logic selftest needs no API and nothing executed it.
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'test.yml'), 'utf8');
  assert.match(workflow, /benchmarks\/agentic\/complete\.py --selftest-offline/,
    'completeness gate selftest must run in CI');
  assert.ok(
    workflow.indexOf('complete.py --selftest-offline') < workflow.indexOf('npm test'),
    'gate logic must be verified before the suite',
  );
});
