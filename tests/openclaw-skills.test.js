#!/usr/bin/env node
// The OpenClaw skill package (.openclaw/skills/) is generated from skills/ by
// scripts/build-openclaw-skills.js. These tests fail if the committed copies are
// stale (ruleset drift) or if a description breaks OpenClaw's one-line <160 rule.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { NAMES, render, outPath, sourceBody, DESCRIPTIONS } = require('../scripts/build-openclaw-skills');

const root = path.join(__dirname, '..');

for (const name of NAMES) {
  test(`${name}: committed OpenClaw skill matches the generator`, () => {
    const onDisk = fs.readFileSync(outPath(name), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(onDisk, render(name), 'stale — run: node scripts/build-openclaw-skills.js');
  });

  test(`${name}: body is the canonical skills/${name} body, verbatim`, () => {
    const onDisk = fs.readFileSync(outPath(name), 'utf8').replace(/\r\n/g, '\n');
    assert.ok(onDisk.endsWith(sourceBody(name)), 'body drifted from skills/' + name);
  });

  test(`${name}: description is one line under 160 chars`, () => {
    const d = DESCRIPTIONS[name];
    assert.ok(d.length <= 160 && !d.includes('\n'), 'description too long or multiline');
  });
}

test('nothing is shipped that the repo no longer has', () => {
  // The other direction: every generated dir must correspond to a real skill. A
  // renamed skill used to leave its old directory behind — regeneration only ever
  // wrote, never removed — and publish-openclaw-skills.js publishes every dir it
  // finds, so the dead skill reached ClawHub. The generator now prunes; this is
  // the check for a tree that was edited by hand or generated before the fix.
  const generated = fs.readdirSync(path.join(root, '.openclaw', 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  const shipped = fs.readdirSync(path.join(root, 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(root, 'skills', e.name, 'SKILL.md')))
    .map((e) => e.name)
    .sort();
  assert.deepEqual(generated, shipped, '.openclaw/skills/ has stale or missing skill directories');
});

test('every skill under skills/ is shipped, not just the described ones', () => {
  // The generator keyed off the DESCRIPTIONS map, so a new skill was silently
  // absent from .openclaw/ while both the build and this suite stayed green.
  const dir = path.join(__dirname, '..', 'skills');
  const onDisk = fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md')))
    .map((e) => e.name)
    .sort();

  assert.deepEqual(NAMES, onDisk, 'NAMES must be derived from skills/, not a hardcoded list');
  for (const name of onDisk) {
    assert.ok(fs.existsSync(outPath(name)), `${name} has no committed .openclaw copy — run the build`);
  }
});
