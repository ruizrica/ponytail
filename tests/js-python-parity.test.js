#!/usr/bin/env node
// The mode filter exists twice: filterSkillBodyForMode in
// hooks/ponytail-instructions.js, and _filter_skill_body_for_mode in
// __init__.py (the Hermes plugin). This session found four defects of exactly
// that shape — a hand-maintained twin that never got the fix — including two in
// this very pair (the unquoted-example anchor, and 'review' as a default).
//
// Reading the two side by side is what let those through. So compare them by
// execution over a corpus instead: any future edit to one side without the
// other now fails here rather than shipping as silent divergence.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('child_process');

const { filterSkillBodyForMode } = require('../hooks/ponytail-instructions.js');

const root = path.join(__dirname, '..');

function pythonExe() {
  for (const cmd of ['python3', 'python']) {
    if (spawnSync(cmd, ['-c', 'import sys'], { encoding: 'utf8' }).status === 0) return cmd;
  }
  return null;
}

const PY = pythonExe();

// Shapes that have actually mattered: a prose bullet that starts with a mode
// word, the quoted worked example, the bolded table label, CRLF, frontmatter
// with and without CRLF, a table label that is not a mode, and the modes a
// caller can pass that are not intensity levels.
const CASES = [
  { name: 'plain rules incl. prose bullet starting with a mode word', mode: 'lite', body: '# Rules\n- No unrequested abstractions: keep it simple.\n- Full: this is prose, not an example\n' },
  { name: 'quoted worked examples', mode: 'lite', body: '# Rules\n- lite: "one line"\n- full: "normal"\n- ultra: "max"\n' },
  { name: 'intensity table', mode: 'full', body: '| **Lite** | minimal |\n| **Full** | normal |\n| **Ultra** | max |\n' },
  { name: 'table label with surrounding spaces and caps', mode: 'ultra', body: '|  **lite**  | minimal |\n|  **ULTRA** | max |\n' },
  { name: 'table label that is not a mode', mode: 'lite', body: '| **Rule** | keep me |\n| **Full** | drop in lite |\n' },
  { name: 'crlf body', mode: 'full', body: '# Rules\r\n- lite: "x"\r\n- full: "y"\r\n' },
  { name: 'frontmatter', mode: 'lite', body: '---\nname: ponytail\n---\n\n# Rules\n- lite: "x"\n' },
  { name: 'frontmatter crlf', mode: 'full', body: '---\r\nname: p\r\n---\r\n\r\n# Rules\r\n' },
  { name: 'unknown mode falls back to the default', mode: 'banana', body: '- lite: "x"\n- full: "y"\n' },
  { name: 'off mode', mode: 'off', body: '- lite: "x"\n- full: "y"\n' },
  { name: 'example without a quote is prose', mode: 'lite', body: '- ultra: no quote here\n' },
  { name: 'mixed-case example labels', mode: 'full', body: '- Lite: "x"\n- FULL: "y"\n' },
  { name: 'colon inside the example text', mode: 'lite', body: '- lite: "a: b"\n' },
  { name: 'indented table row', mode: 'full', body: ' | **Lite** | x |\n' },
  { name: 'empty body', mode: 'full', body: '' },
  { name: 'no trailing newline', mode: 'full', body: '# R\n- lite: "x"' },
];

const PY_HARNESS = `
import importlib.util, json, sys

spec = importlib.util.spec_from_file_location("hermes_ponytail", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
sys.modules["hermes_ponytail"] = mod
spec.loader.exec_module(mod)

cases = json.load(open(sys.argv[2], encoding="utf-8"))
print(json.dumps([mod._filter_skill_body_for_mode(c["body"], c["mode"]) for c in cases]))
`;

// KNOWN AND ACCEPTED DIFFERENCE, asserted rather than papered over: the JS side
// splits on /\\r?\\n/ and rejoins, so a body ending in a newline keeps it, while
// Python's splitlines() drops it. The caller (__init__.py:139) interpolates the
// result last in its f-string, so nothing is concatenated onto that final line
// and the difference is invisible in what the model receives.
function normalizeTrailingNewline(text) {
  return String(text).replace(/\n+$/, '');
}

test('the mode filter agrees between JS and Python on every case', { skip: !PY && 'python not available' }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-parity-'));
  try {
    const corpusPath = path.join(tmp, 'corpus.json');
    const harnessPath = path.join(tmp, 'harness.py');
    fs.writeFileSync(corpusPath, JSON.stringify(CASES));
    fs.writeFileSync(harnessPath, PY_HARNESS);

    const run = spawnSync(PY, [harnessPath, path.join(root, '__init__.py'), corpusPath], {
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, `python harness failed:\n${run.stderr}`);
    const pyResults = JSON.parse(run.stdout);

    CASES.forEach((c, i) => {
      const js = filterSkillBodyForMode(c.body, c.mode);
      assert.equal(
        normalizeTrailingNewline(pyResults[i]),
        normalizeTrailingNewline(js),
        `JS and Python mode filters diverge on: ${c.name}`,
      );
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the only tolerated difference is the trailing newline, and it is only a newline', { skip: !PY && 'python not available' }, () => {
  // If a future edit makes the two disagree about anything else, the test above
  // catches it. This one pins that the tolerated difference stays the narrow
  // thing it is: whitespace at the very end, never content.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-parity-'));
  try {
    const corpusPath = path.join(tmp, 'corpus.json');
    const harnessPath = path.join(tmp, 'harness.py');
    fs.writeFileSync(corpusPath, JSON.stringify(CASES));
    fs.writeFileSync(harnessPath, PY_HARNESS);
    const run = spawnSync(PY, [harnessPath, path.join(root, '__init__.py'), corpusPath], {
      encoding: 'utf8',
    });
    const pyResults = JSON.parse(run.stdout);
    for (const [i, c] of CASES.entries()) {
      const js = filterSkillBodyForMode(c.body, c.mode);
      const py = pyResults[i];
      if (js === py) continue;
      assert.equal(
        js.trimEnd(),
        py.trimEnd(),
        `difference on "${c.name}" is not trailing whitespace`,
      );
      assert.ok(
        !js.endsWith('\n\n') && !py.endsWith('\n\n'),
        `"${c.name}" suggests more than one trailing newline is involved`,
      );
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('config dir resolution agrees with the JS getConfigDir contract', { skip: !PY && 'python not available' }, () => {
  // XDG first, then a platform branch, then ~/.config. Pinned because a host
  // adapter computing a different config path would read a default the user
  // never set — silent, and impossible to notice without this.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-parity-'));
  try {
    const harnessPath = path.join(tmp, 'cfg.py');
    fs.writeFileSync(
      harnessPath,
      `import importlib.util, sys, json
spec = importlib.util.spec_from_file_location("hermes_ponytail", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
sys.modules["hermes_ponytail"] = mod
spec.loader.exec_module(mod)
print(json.dumps(str(mod._config_dir())))
`,
    );
    const run = spawnSync(PY, [harnessPath, path.join(root, '__init__.py')], {
      encoding: 'utf8',
      env: { ...process.env, XDG_CONFIG_HOME: tmp },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(JSON.parse(run.stdout), path.join(tmp, 'ponytail'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
