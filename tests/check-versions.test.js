#!/usr/bin/env node
// The version guard only ever ran in CI, so nothing pinned its tag-matching
// logic — which is how a prerelease tag silently skipped the whole check and
// reproduced the #260 failure (stale manifests, tag ahead) with the guard mute.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const pinned = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

function run(env) {
  return spawnSync(process.execPath, [path.join(root, 'scripts', 'check-versions.js')], {
    env: { ...process.env, GITHUB_REF_TYPE: '', GITHUB_REF_NAME: '', ...env },
    encoding: 'utf8',
  });
}

test('passes on a normal run and on a matching release tag', () => {
  assert.equal(run({}).status, 0);
  assert.equal(run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: `v${pinned}` }).status, 0);
  assert.equal(run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: pinned }).status, 0, 'a v-less tag is fine too');
});

test('fails when a release tag is ahead of the pinned version', () => {
  const result = run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v9.9.9' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not match version/);
});

test('checks prerelease tags against their numeric core', () => {
  // This is the regression: v4.10.0-rc.1 used to skip the check entirely.
  const matching = run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: `v${pinned}-rc.1` });
  assert.equal(matching.status, 0, 'a prerelease of the pinned version must pass');

  const stale = run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v0.9.0-rc.1' });
  assert.equal(stale.status, 1, 'a stale prerelease tag must be caught, not skipped');
  assert.match(stale.stderr, /does not match version/);
});

test('rejects a tag that only starts with the version', () => {
  // A bare prefix match let these through as if they were the release version:
  // the numeric core must END at the version, with only a semver suffix allowed
  // after it. Otherwise a stray v4.10.0.1 tag ships with the guard silent, which
  // is the "tag ahead of the manifests" case this check exists to catch.
  for (const tag of [`v${pinned}.1`, `v${pinned}extra`, `v${pinned} `]) {
    const result = run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: tag });
    assert.notEqual(result.status, 0, `tag ${JSON.stringify(tag)} must not pass as ${pinned}`);
  }
});

test('accepts a build-metadata suffix on the release tag', () => {
  const result = run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: `v${pinned}+build.5` });
  assert.equal(result.status, 0, 'semver build metadata is a real suffix, not a stale tag');
});

test('fails loudly when a release tag carries no version', () => {
  const result = run({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'release-latest' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /carries no X\.Y\.Z version/);
});

test('tag checks are ignored outside a tag build', () => {
  const result = run({ GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: 'v9.9.9' });
  assert.equal(result.status, 0, 'a branch named like a version must not trip the tag check');
});
