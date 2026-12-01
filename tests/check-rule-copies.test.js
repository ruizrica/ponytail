#!/usr/bin/env node
// check-rule-copies.js is the guard that keeps the one ruleset identical across
// ~10 host ecosystems, and its only caller was CI. These tests build a sandbox
// copy of the tree and prove each of its failure modes actually fails — a guard
// that cannot fail is not a guard.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');

// Every file the guard reads, mirrored into the sandbox at the same relative path.
const FILES = [
  'AGENTS.md',
  'skills/ponytail/SKILL.md',
  '.cursor/rules/ponytail.mdc',
  '.windsurf/rules/ponytail.md',
  '.clinerules/ponytail.md',
  '.agents/rules/ponytail.md',
  '.qoder/rules/ponytail.md',
  '.github/copilot-instructions.md',
  '.kiro/steering/ponytail.md',
];

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-rulecopies-'));
  for (const rel of FILES) {
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(root, rel), dest);
  }
  const script = path.join(dir, 'scripts', 'check-rule-copies.js');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(path.join(root, 'scripts', 'check-rule-copies.js'), script);
  return { dir, script };
}

function run(script) {
  return spawnSync(process.execPath, [script], { encoding: 'utf8' });
}

function replaceIn(dir, rel, from, to) {
  const file = path.join(dir, rel);
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.includes(from), `fixture drifted: ${rel} no longer contains ${JSON.stringify(from)}`);
  fs.writeFileSync(file, text.replace(from, to));
}

test('passes on the tree as committed', () => {
  const { dir, script } = sandbox();
  try {
    const result = run(script);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Rule copies match AGENTS\.md/);
    assert.match(result.stdout, /rule invariants present/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fails when a host copy drifts from AGENTS.md', () => {
  const { dir, script } = sandbox();
  try {
    fs.appendFileSync(path.join(dir, '.windsurf/rules/ponytail.md'), '\ndrifted line\n');
    const result = run(script);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\.windsurf\/rules\/ponytail\.md drifted from AGENTS\.md/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fails when a rule invariant disappears from SKILL.md', () => {
  const { dir, script } = sandbox();
  try {
    replaceIn(dir, 'skills/ponytail/SKILL.md', 'ONE runnable check', 'a runnable check');
    const result = run(script);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /skills\/ponytail\/SKILL\.md is missing rule invariant/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fails when a rule invariant disappears from AGENTS.md', () => {
  const { dir, script } = sandbox();
  try {
    replaceIn(dir, 'AGENTS.md', 'input validation at trust boundaries', 'input validation');
    const result = run(script);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /AGENTS\.md is missing rule invariant/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fails when a host copy is missing entirely', () => {
  // A host adapter silently disappearing from the tree must not read as success.
  const { dir, script } = sandbox();
  try {
    fs.rmSync(path.join(dir, '.kiro/steering/ponytail.md'));
    const result = run(script);
    assert.notEqual(result.status, 0, 'a missing copy must not pass');
    // Actionable message, not a raw ENOENT stack trace.
    assert.match(result.stderr, /is missing; every host rule copy must exist/);
    assert.ok(!/ENOENT/.test(result.stderr), 'must not leak a raw fs error');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// The guard checks the copies it knows about. It cannot see a copy somebody adds
// for a new host and forgets to register — that copy then drifts forever with
// nothing comparing it, which is exactly how the generated .openclaw copy went
// stale (bc64403). This is the missing direction: scan the host directories for
// anything carrying the ruleset that the registry does not know about.
test('no ruleset copy exists in a host directory without being registered', () => {
  const REGISTERED = new Set([
    'AGENTS.md',
    'skills/ponytail/SKILL.md',
    '.cursor/rules/ponytail.mdc',
    '.windsurf/rules/ponytail.md',
    '.clinerules/ponytail.md',
    '.agents/rules/ponytail.md',
    '.qoder/rules/ponytail.md',
    '.github/copilot-instructions.md',
    '.kiro/steering/ponytail.md',
  ]);
  const PHRASE = 'lazy senior';
  const SKIP_DIRS = new Set(['.git', 'node_modules', '.context', '.auto']);
  const found = [];

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(abs);
      } else if (/\.(md|mdc|txt)$/.test(entry.name)) {
        let text = '';
        try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
        if (text.includes(PHRASE)) found.push(path.relative(root, abs));
      }
    }
  };
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('.')) walk(path.join(root, entry.name));
  }

  // .openclaw/skills/ is generated and compared by openclaw-skills.test.js, which
  // holds it byte-for-byte against skills/, so it needs no entry here.
  const unregistered = found.filter(
    (rel) => !REGISTERED.has(rel) && !rel.startsWith('.openclaw/skills/'),
  );
  assert.deepEqual(
    unregistered,
    [],
    'these carry the ruleset but check-rule-copies.js does not compare them: ' +
      unregistered.join(', ') + ' — register each one or delete it',
  );
});
