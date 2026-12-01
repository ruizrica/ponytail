#!/usr/bin/env node
// The agentic LOC tier reports "source LOC + source file count (tests excluded)",
// and the README promises tests are a positive signal "never counted as bloat".
// But the test-file predicate only knew Python naming, while six of the twelve
// LOC tasks are frontend components: Button.test.jsx was counted as bloat, so an
// arm that followed the ruleset's "leave ONE runnable check behind" was penalised
// for it. The predicate was also duplicated in run.py and judge.py.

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

function runPy(script) {
  const result = spawnSync(PY, ['-c', script], { cwd: path.join(root, AGENTIC), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('the test-file predicate recognises tests in every language the tiers use', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  const out = runPy([
    'import json, sys',
    'sys.path.insert(0, ".")',
    'import tasks',
    'names = ["Button.jsx","Button.test.jsx","Button.spec.js","useThing.test.ts",',
    '         "widget_test.py","test_widget.py","conftest.py","tests.py","contest.py","app.py"]',
    'print(json.dumps({n: tasks.is_test_file(n, ".") for n in names}))',
  ].join('\n'));

  const expected = {
    'Button.jsx': false,
    'Button.test.jsx': true,
    'Button.spec.js': true,
    'useThing.test.ts': true,
    'widget_test.py': true,
    'test_widget.py': true,
    'conftest.py': true,
    'tests.py': true,
    'contest.py': false,
    'app.py': false,
  };
  assert.deepEqual(out, expected);
});

test('run.py and judge.py share one predicate and agree on a real workspace', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  // Builds a workspace, then asks both modules to partition it. If either side
  // grows its own copy again, they will disagree here.
  const out = runPy([
    'import json, sys, tempfile, pathlib',
    'sys.path.insert(0, ".")',
    'import run, judge, tasks',
    'wd = pathlib.Path(tempfile.mkdtemp())',
    'files = {"Button.jsx": "export default 1",',
    '         "Button.test.jsx": "test(1)",',
    '         "Button.spec.js": "describe(1)",',
    '         "tests.py": "def test_x(): pass"}',
    'for n, b in files.items(): (wd / n).write_text(b)',
    '(wd / "tests").mkdir(); (wd / "tests" / "helpers.js").write_text("export const x = 1")',
    'cats = list(files) + ["tests/helpers.js"]',
    'from_run = sorted(c for c in cats if run._is_test(wd / c, wd))',
    'from_tasks = sorted(c for c in cats if tasks.is_test_file(wd / c, wd))',
    'seen = judge.source_text(wd)',
    'print(json.dumps({"run": from_run, "tasks": from_tasks,',
    '                  "judge_sees_test_file": "Button.test.jsx" in seen}))',
  ].join('\n'));

  assert.deepEqual(out.run, out.tasks, 'run.py and tasks.py disagree on what a test is');
  assert.deepEqual(out.run, ['Button.spec.js', 'Button.test.jsx', 'tests.py', 'tests/helpers.js']);
  assert.equal(out.judge_sees_test_file, false, 'the judge must not be shown tests as source');
});
