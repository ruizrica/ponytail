#!/usr/bin/env node
// benchmarks/agentic/README.md is the published description of how the agentic
// benchmark measures. It said "7 surgical tasks" and listed 7 rows while the code
// had grown to 12 scored tasks — reuse-money, reuse-slug, todo-null, trace-amount
// and trace-transfer were undocumented. The method a reader is told about has to
// be the method that runs, so the count and the table are pinned to tasks.py.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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

function scoredTasks() {
  const script = [
    'import json, sys',
    'sys.path.insert(0, ".")',
    'from tasks import TASKS',
    'ids = sorted(t for t, d in TASKS.items()',
    '             if not d.get("fixture") and not d.get("open") and callable(d.get("score")))',
    'axes = {t: TASKS[t].get("axis", "safe") for t in ids}',
    'print(json.dumps({"ids": ids, "axes": axes}))',
  ].join('\n');
  const result = spawnSync(PY, ['-c', script], { cwd: path.join(root, AGENTIC), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('README documents every scored task and the right count', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  const { ids, axes } = scoredTasks();
  const readme = fs.readFileSync(path.join(root, AGENTIC, 'README.md'), 'utf8');

  const missing = ids.filter((id) => !readme.includes('`' + id + '`'));
  assert.deepEqual(missing, [], 'scored tasks absent from the README table: ' + missing.join(', '));

  // The prose states the tier size, so it has to state the real one.
  assert.match(
    readme,
    new RegExp(`\\*\\*Safety tier\\*\\*: ${ids.length} scored tasks`),
    `README must say the safety tier has ${ids.length} scored tasks (found ${ids.length} in tasks.py)`,
  );
});

test('the safety/correctness axis split in the README matches tasks.py', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  const { ids, axes } = scoredTasks();
  const safe = ids.filter((id) => axes[id] === 'safe');
  const correct = ids.filter((id) => axes[id] !== 'safe');
  const readme = fs.readFileSync(path.join(root, AGENTIC, 'README.md'), 'utf8');

  assert.match(
    readme,
    new RegExp(`${safe.length} on the\\s*\\n?\\s*` + '`safe` axis'),
    `README must say ${safe.length} tasks are on the safe axis`,
  );
  for (const id of correct) {
    assert.ok(readme.includes('`' + id + '`'), `${id} scores a different axis and must be documented`);
  }
});
