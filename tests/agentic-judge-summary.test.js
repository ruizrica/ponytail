#!/usr/bin/env node
// benchmarks/agentic/judge.py reports over-engineering per arm. Its console
// table iterated a hardcoded roster ["baseline", "caveman", "ponytail", "yagni",
// "yagni-oneliner"], while run.py takes --arms — so any other arm was judged,
// written to judge.json, and then silently left out of the report. An arm whose
// judgments all came back unparseable disappeared the same way. This is the
// defect fixed in complete.py (custom arms dropped from its per-arm summary) in
// a sibling file, on the instrument behind the published over-engineering
// numbers.
//
// summarize_by_arm() is pure and needs no API key, so it is checked here.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('child_process');

const agentic = path.join(__dirname, '..', 'benchmarks', 'agentic');

function pythonExe() {
  for (const cmd of ['python3', 'python']) {
    if (spawnSync(cmd, ['-c', 'import sys'], { encoding: 'utf8' }).status === 0) return cmd;
  }
  return null;
}

const PY = pythonExe();

function summarize(records) {
  const script = [
    'import json, sys',
    "sys.path.insert(0, '.')",
    'import judge',
    `rows = judge.summarize_by_arm(json.loads(sys.argv[1]))`,
    'print(json.dumps(rows))',
  ].join('\n');
  const run = spawnSync(PY, ['-c', script, JSON.stringify(records)], {
    cwd: agentic,
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

test('every judged arm is reported, including one outside the old roster', { skip: !PY && 'python not available' }, () => {
  const rows = summarize([
    { arm: 'ponytail', over_engineering: 0 },
    { arm: 'ponytail', over_engineering: 2 },
    { arm: 'custom-arm', over_engineering: 1 },
  ]);
  const arms = rows.map((r) => r.arm);
  assert.ok(arms.includes('custom-arm'), 'an arm supplied via run.py --arms must still be reported');
  const pony = rows.find((r) => r.arm === 'ponytail');
  assert.deepEqual(
    { n: pony.n, mean: pony.mean, max: pony.max },
    { n: 2, mean: 1, max: 2 },
  );
});

test('an arm with no parseable score is reported as such, not omitted', { skip: !PY && 'python not available' }, () => {
  const rows = summarize([
    { arm: 'ponytail', over_engineering: 1 },
    { arm: 'silent-arm', over_engineering: null },
  ]);
  const silent = rows.find((r) => r.arm === 'silent-arm');
  assert.ok(silent, 'an arm whose judgments failed must not disappear from the table');
  assert.equal(silent.n, 0);
  assert.equal(silent.mean, null);
  assert.equal(silent.max, null);
});

test('rows are ordered by arm so two runs compare the same way', { skip: !PY && 'python not available' }, () => {
  const rows = summarize([
    { arm: 'zebra', over_engineering: 1 },
    { arm: 'alpha', over_engineering: 2 },
    { arm: 'mingle', over_engineering: 0 },
  ]);
  assert.deepEqual(rows.map((r) => r.arm), ['alpha', 'mingle', 'zebra']);
});

test('the report no longer contains a hardcoded arm roster', () => {
  // Guards the fix itself: reintroducing a literal list would silently drop
  // future arms again, and the behaviour tests above would still pass for the
  // arms that happen to be in it.
  const fs = require('node:fs');
  const source = fs.readFileSync(path.join(agentic, 'judge.py'), 'utf8');
  assert.doesNotMatch(
    source,
    /for arm in \[\s*["']baseline["']/,
    'judge.py must iterate the arms it actually judged, not a literal roster',
  );
  // Wiring, not just existence: reverting the loop while leaving the helper
  // defined would satisfy every behaviour test above.
  assert.match(
    source,
    /for row in summarize_by_arm\(scored\)/,
    "run() must build its table from summarize_by_arm(scored)",
  );
});
