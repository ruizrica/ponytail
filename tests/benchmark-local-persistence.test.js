#!/usr/bin/env node
// benchmarks/benchmark-local.py wrote its results file only after the whole
// matrix finished. Every call has a 180s timeout and no error handling, so one
// timeout, one HTTP error, or a Ctrl-C discarded every completed cell — an hour
// of Ollama runs, gone. judge.py, the sibling harness, already persists after
// each cell for exactly this reason.
//
// Tested offline by substituting the model call: the network is the only thing
// that needs Ollama, so a fake call_ollama exercises the real run() and the real
// file write. Run against a copy of the script so the checkout's
// benchmark-local-results.json is never touched.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');

function pythonExe() {
  for (const cmd of ['python3', 'python']) {
    if (spawnSync(cmd, ['-c', 'import sys'], { encoding: 'utf8' }).status === 0) return cmd;
  }
  return null;
}

const PY = pythonExe();

const DRIVER = `
import importlib.util, json, sys
from pathlib import Path

spec = importlib.util.spec_from_file_location('bl', 'benchmarks/benchmark-local.py')
mod = importlib.util.module_from_spec(spec)
sys.modules['bl'] = mod
spec.loader.exec_module(mod)

calls = {'n': 0}
def fake(model, system_prompt, user_prompt, url, limit=5):
    calls['n'] += 1
    if calls['n'] > limit:
        raise TimeoutError('simulated timeout')
    return ('\`\`\`python\\ndef f():\\n    return 1\\n\`\`\`', 0.5)

mod.call_ollama = fake
try:
    mod.run('mock-model', 1, 'http://unused')
except TimeoutError:
    pass

out = Path('benchmarks/benchmark-local-results.json')
if not out.exists():
    print('FAIL: a mid-run failure discarded every completed cell')
    sys.exit(1)
data = json.loads(out.read_text())
done = sum(len(v) for per in data.values() for v in per.values())
print('cells preserved:', done)
sys.exit(0 if done >= 1 else 1)
`;

test('a mid-run failure keeps the cells already measured', { skip: !PY && 'python not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-bl-'));
  try {
    fs.mkdirSync(path.join(dir, 'benchmarks', 'arms'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'skills', 'ponytail'), { recursive: true });
    fs.copyFileSync(path.join(root, 'benchmarks', 'benchmark-local.py'), path.join(dir, 'benchmarks', 'benchmark-local.py'));
    fs.copyFileSync(path.join(root, 'benchmarks', 'prompts.json'), path.join(dir, 'benchmarks', 'prompts.json'));
    fs.copyFileSync(path.join(root, 'benchmarks', 'arms', 'caveman-SKILL.md'), path.join(dir, 'benchmarks', 'arms', 'caveman-SKILL.md'));
    fs.copyFileSync(path.join(root, 'skills', 'ponytail', 'SKILL.md'), path.join(dir, 'skills', 'ponytail', 'SKILL.md'));

    const run = spawnSync(PY, ['-c', DRIVER], { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, 0, `harness lost its progress:\n${run.stdout}\n${run.stderr}`);
    assert.match(run.stdout, /cells preserved: [1-9]/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the LOC-vs-baseline table derives its arms instead of listing two', () => {
  // A fourth arm added to load_arms() would otherwise be measured, written to
  // the JSON, and missing from the summary — the silent-omission defect fixed in
  // complete.py and judge.py.
  const source = fs.readFileSync(path.join(root, 'benchmarks', 'benchmark-local.py'), 'utf8');
  assert.doesNotMatch(
    source,
    /for arm in \([^)]*"caveman"[^)]*"ponytail"[^)]*\):/,
    'the summary must iterate the arms it actually loaded',
  );
  assert.match(source, /for arm in \[a for a in arms if a != "baseline"\]/);
});
