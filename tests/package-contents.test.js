#!/usr/bin/env node
// Nothing checked what actually ships in the published package. `files` in
// package.json decides that, and the runtime depends on several entries being
// right: hooks/ponytail-instructions.js reads AGENTS.md and skills/*/SKILL.md at
// call time, and the two shipped scripts require hooks/ponytail-config.js. A
// dropped entry would break installed users while every local test still passed,
// because tests run against the checkout rather than the tarball.
//
// Verified with `npm pack --dry-run --json` so this measures the real file list,
// not a re-implementation of npm's matching rules.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');

function tarball() {
  const run = spawnSync('npm', ['pack', '--dry-run', '--json'], {
    cwd: root,
    encoding: 'utf8',
    // Offline-safe: --dry-run computes the file list without contacting the
    // registry, and npm is a test-time tool, not a new dependency.
    timeout: 60000,
  });
  assert.equal(run.status, 0, `npm pack --dry-run failed:\n${run.stderr}`);
  return JSON.parse(run.stdout)[0].files.map((f) => f.path);
}

const FILES = tarball();

test('the package ships the ruleset sources the runtime reads', () => {
  // AGENTS.md is the fallback ruleset; skills/ holds every mode body.
  assert.ok(FILES.includes('AGENTS.md'), 'AGENTS.md must ship — the fallback ruleset reads it');
  const skills = FILES.filter((f) => /^skills\/[^/]+\/SKILL\.md$/.test(f));
  const onDisk = fs.readdirSync(path.join(root, 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(root, 'skills', e.name, 'SKILL.md')))
    .map((e) => e.name);
  assert.deepEqual(skills.map((f) => f.split('/')[1]).sort(), onDisk.sort(), 'every shipped skill must be packaged');
});

test('every relative require in a shipped module resolves inside the tarball', () => {
  const shipped = new Set(FILES);
  const modules = FILES.filter((f) => /\.(js|mjs)$/.test(f));
  assert.ok(modules.length > 0, 'expected shipped js modules');
  const broken = [];
  for (const rel of modules) {
    const source = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const match of source.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), match[1]));
      const ok = [target, `${target}.js`, `${target}.mjs`, `${target}/index.js`].some((c) => shipped.has(c));
      if (!ok) broken.push(`${rel} -> ${match[1]}`);
    }
  }
  assert.deepEqual(broken, [], 'a shipped module requires a file the package does not include');
});

test('test files are not shipped to users', () => {
  const tests = FILES.filter((f) => /(^|\/)test\//.test(f) || /\.test\.(js|mjs)$/.test(f));
  assert.deepEqual(tests, [], 'published package must not carry its own test suite');
});
