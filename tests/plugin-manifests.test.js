#!/usr/bin/env node
// Five host plugin manifests ship the same product to different ecosystems.
// scripts/check-versions.js only compares their `version`, and six hosts have
// their own structural test (copilot, gemini, grok, hermes, opencode, qoder) —
// but .claude-plugin, .codex-plugin, .devin-plugin and .github/plugin had none.
// That asymmetry let .claude-plugin/plugin.json drop `license` while its four
// siblings kept it. Identity fields are derived from package.json here, so all
// five are held to the same source of truth.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const MANIFESTS = [
  '.claude-plugin/plugin.json',
  '.codex-plugin/plugin.json',
  '.devin-plugin/plugin.json',
  '.github/plugin/plugin.json',
  '.qoder-plugin/plugin.json',
];

const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

test('every plugin manifest declares the identity fields', () => {
  for (const rel of MANIFESTS) {
    const m = read(rel);
    for (const field of ['name', 'version', 'description', 'author', 'license']) {
      assert.ok(m[field] !== undefined, `${rel} is missing "${field}"`);
    }
  }
});

test('identity fields agree with package.json', () => {
  for (const rel of MANIFESTS) {
    const m = read(rel);
    assert.equal(m.name, 'ponytail', `${rel} name`);
    assert.equal(m.license, pkg.license, `${rel} license must match package.json`);
    assert.equal(m.version, pkg.version, `${rel} version must match package.json`);
    assert.equal(m.author?.name, pkg.author.name, `${rel} author.name must match package.json`);
    assert.ok(String(m.description).length > 20, `${rel} description is too short to be real`);
  }
});

test('the manifests share one description and author', () => {
  // A host-specific description is fine in principle, but today they are one
  // product; if that changes deliberately, change this test with the reason.
  const descriptions = new Set(MANIFESTS.map((rel) => read(rel).description));
  assert.equal(descriptions.size, 1, 'plugin manifests disagree on the description');

  const authors = new Set(MANIFESTS.map((rel) => JSON.stringify(read(rel).author)));
  assert.equal(authors.size, 1, 'plugin manifests disagree on the author object');
});
