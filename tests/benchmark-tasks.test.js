#!/usr/bin/env node
// benchmarks/prompts.json is the canonical task list. It used to be duplicated as
// a hardcoded TASKS tuple in benchmarks/benchmark-local.py, and the copies had
// drifted (debounce ended in a period instead of an em dash; the countdown id was
// "countdown" not "react-countdown"). Those two harnesses claim to run "the same
// 5 tasks", so a second copy makes the results incomparable.
//
// Also checks the other direction: every canonical task must be recognised by the
// correctness gate. `identifyTask()` returns null for an unknown task and the gate
// then reports "skipped" with pass:1 — so a new task added to prompts.json without
// a matching grader would silently pass every arm.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('child_process');

const correctness = require('../benchmarks/correctness');

const root = path.join(__dirname, '..');
const prompts = JSON.parse(fs.readFileSync(path.join(root, 'benchmarks', 'prompts.json'), 'utf8'));

function pythonExe() {
  for (const cmd of ['python3', 'python']) {
    if (spawnSync(cmd, ['-c', 'import sys'], { encoding: 'utf8' }).status === 0) return cmd;
  }
  return null;
}

const PY = pythonExe();

test('prompts.json task ids are unique and non-empty', () => {
  const ids = prompts.tasks.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate task id');
  assert.ok(ids.every((id) => typeof id === 'string' && id.length > 0));
  assert.ok(prompts.tasks.every((t) => typeof t.prompt === 'string' && t.prompt.length > 10));
});

test('benchmark-local.py runs the canonical task list, not a copy', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  const script = [
    'import importlib.util, json',
    "spec = importlib.util.spec_from_file_location('bl', 'benchmarks/benchmark-local.py')",
    'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'print(json.dumps([[i, p] for i, p in m.TASKS]))',
  ].join('\n');
  const result = spawnSync(PY, ['-c', script], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);

  const localTasks = JSON.parse(result.stdout);
  const canonical = prompts.tasks.map((task) => [task.id, task.prompt]);
  assert.deepEqual(localTasks, canonical, 'benchmark-local.py drifted from prompts.json');
});

test('every canonical task is recognised by the correctness gate', () => {
  // A null identifyTask() makes the gate return pass:1 "skipped" for every arm,
  // so an ungradable task would quietly inflate the correctness metric.
  for (const task of prompts.tasks) {
    const result = correctness('```python\nx = 1\n```', { vars: { task: task.prompt } });
    assert.ok(
      !/Unknown task/i.test(result.reason || ''),
      `task "${task.id}" is not graded by benchmarks/correctness.js — add it to identifyTask()`,
    );
  }
});
