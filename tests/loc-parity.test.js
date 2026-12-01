#!/usr/bin/env node
// The LOC metric is implemented twice: benchmarks/loc.js for the promptfoo runs
// and benchmarks/benchmark-local.py for the offline Ollama runs. Nothing compared
// them, and they had drifted — a block comment whose continuation line does not
// start with '*' was counted as code in Python, and a CRLF fence was not matched
// at all, so the whole response got counted. That made the two sets of published
// numbers incomparable.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('child_process');

const loc = require('../benchmarks/loc.js');

const root = path.join(__dirname, '..');

function pythonExe() {
  for (const cmd of ['python3', 'python']) {
    if (spawnSync(cmd, ['-c', 'import sys'], { encoding: 'utf8' }).status === 0) return cmd;
  }
  return null;
}

const PY = pythonExe();

// Fixtures that exercise every branch either implementation has.
const FIXTURES = {
  'plain block comment, non-star continuation': '```js\nfunction f() {\n  /* explain\n     the rest */\n  return 1;\n}\n```',
  'jsdoc block comment': '```js\nfunction g() {\n  /*\n   * explain\n   */\n  return 2;\n}\n```',
  'inline block comment': '```js\nconst x = 1; /* note */\nconst y = 2;\n```',
  'CRLF fences (#339)': '```js\r\nconst a = 1;\r\nconst b = 2;\r\n```',
  'unfenced code': 'const a = 1;\nconst b = 2;',
  'line comments stripped': '```js\n// header\nconst x = 1;\n```',
  'hash comments stripped': '```python\n# header\ndef f():\n    return 1\n```',
  'unfenced with prose': 'Here you go:\n\nconst a = 1;\nconst b = 2;\n\nHope that helps.',
};

function pythonLoc(text) {
  const script = [
    'import importlib.util, json, sys',
    "spec = importlib.util.spec_from_file_location('bl', 'benchmarks/benchmark-local.py')",
    'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    "print(json.dumps(m.count_loc(sys.stdin.read())))",
  ].join('\n');
  const result = spawnSync(PY, ['-c', script], { cwd: root, input: text, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('loc.js and benchmark-local.py agree on every fixture', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  const mismatches = [];
  for (const [name, text] of Object.entries(FIXTURES)) {
    const js = loc(text).score;
    const py = pythonLoc(text);
    if (js !== py) mismatches.push(`${name}: loc.js=${js} python=${py}`);
  }
  assert.deepEqual(mismatches, [], 'the two LOC implementations disagree:\n  ' + mismatches.join('\n  '));
});

test('the drifted cases now agree, and match the documented values', (t) => {
  if (!PY) {
    t.skip('no python interpreter available');
    return;
  }
  // Pinned explicitly so a future "cleanup" of either side is caught, not just
  // relative drift: plain block comment is 3 LOC, CRLF fences are 2.
  assert.equal(loc(FIXTURES['plain block comment, non-star continuation']).score, 3);
  assert.equal(pythonLoc(FIXTURES['plain block comment, non-star continuation']), 3);
  assert.equal(loc(FIXTURES['CRLF fences (#339)']).score, 2);
  assert.equal(pythonLoc(FIXTURES['CRLF fences (#339)']), 2);
});
