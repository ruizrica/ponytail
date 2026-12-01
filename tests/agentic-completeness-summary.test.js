#!/usr/bin/env node
// complete.py's per-arm summary iterated a hardcoded ARMS_ORDER, but run.py takes
// --arms, so any arm outside that list was measured, written to completeness.json,
// and silently left out of the printed report. The completeness pass is the
// counterweight to the LOC metric, so an arm missing from its report is exactly
// the arm whose under-delivery would go unseen.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const AGENTIC = path.join('benchmarks', 'agentic');

function pythonExe() {
  for (const cmd of ['python3', 'python']) {
    if (spawnSync(cmd, ['-c', 'import sys'], { encoding: 'utf8' }).status === 0) return cmd;
  }
  return null;
}

const PY = pythonExe();

test('a custom arm is reported, not silently dropped', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  const script = [
    'import json, sys',
    'sys.path.insert(0, ".")',
    'import complete',
    'scored = [{"arm": "baseline", "completeness": 3},',
    '          {"arm": "ponytail", "completeness": 3},',
    '          {"arm": "ponytail", "completeness": 2},',
    '          {"arm": "yagni-two", "completeness": 1},',
    '          {"arm": "unscored", "completeness": None}]',
    'print(json.dumps(complete.summarize_by_arm(scored)))',
  ].join('\n');
  const result = spawnSync(PY, ['-c', script], { cwd: path.join(root, AGENTIC), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const rows = JSON.parse(result.stdout);

  const arms = rows.map((r) => r[0]);
  assert.ok(arms.includes('yagni-two'), 'an arm outside ARMS_ORDER must still be reported');
  assert.ok(!arms.includes('unscored'), 'arms with no integer score contribute no row');

  // ARMS_ORDER first, extras afterwards.
  assert.deepEqual(arms, ['baseline', 'ponytail', 'yagni-two']);

  const ponytail = rows.find((r) => r[0] === 'ponytail');
  assert.deepEqual(ponytail, ['ponytail', 2, 2.5, 2], 'mean/min over the scored cells');
});
