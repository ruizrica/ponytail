#!/usr/bin/env node
// Unit tests for the shared instruction builder. Every other test reaches this
// module only through a spawned hook process, which left the failure paths and
// the mode filter uncovered — the fallback in particular shipped a second,
// hand-maintained copy of the ruleset that had silently drifted from SKILL.md.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  filterSkillBodyForMode,
  getFallbackInstructions,
  getPonytailInstructions,
} = require('../hooks/ponytail-instructions');

const ROOT = path.join(__dirname, '..');
const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');

test('fallback serves AGENTS.md, the canonical compact ruleset', () => {
  const out = getFallbackInstructions('lite');

  assert.match(out, /^PONYTAIL MODE ACTIVE — level: lite/);
  // A distinctive sentence from AGENTS.md, proving it is the source.
  assert.ok(out.includes('The best code is the code never written.'));
  // Frontmatter and the repo-self note are stripped; the body is verbatim.
  assert.ok(!out.includes('(Yes, this file also applies'));
  assert.match(out, /Does it already exist in this codebase\?/);
});

test('fallback carries the mode header and the off-switch', () => {
  const out = getFallbackInstructions('ultra');
  assert.match(out, /level: ultra/);
  // Operational affordances AGENTS.md does not carry must survive.
  assert.ok(out.includes('"stop ponytail"'));
  assert.ok(out.includes('/ponytail lite|full|ultra'));
});

test('fallback drifts from AGENTS.md only by the stripped note', () => {
  // Pin the derivation: if someone edits AGENTS.md, the fallback follows for
  // free. If someone reintroduces a hand-maintained copy, this fails.
  const expectedBody = agents
    .replace(/^---[\s\S]*?---\s*/, '')
    .replace(/\n\n\(Yes, this file also applies[\s\S]*?\)\s*$/, '')
    .trim();
  assert.ok(getFallbackInstructions('full').endsWith(expectedBody));
});

test('filterSkillBodyForMode keeps only the active intensity row and example', () => {
  const body = [
    '## Intensity',
    '',
    '| Level | What change |',
    '|-------|------------|',
    '| **lite** | name the lazier alternative |',
    '| **full** | the ladder enforced |',
    '| **ultra** | YAGNI extremist |',
    '',
    'Example:',
    '- lite: "Done, cache added."',
    '- full: "`@lru_cache` on the fetch function."',
    '- ultra: "No cache until a profiler says so."',
  ].join('\n');

  const lite = filterSkillBodyForMode(body, 'lite');
  assert.ok(lite.includes('| **lite** |'));
  assert.ok(!lite.includes('| **full** |'));
  assert.ok(!lite.includes('| **ultra** |'));
  assert.ok(lite.includes('- lite: "Done, cache added."'));
  assert.ok(!lite.includes('- full: "`@lru_cache` on the fetch function."'));
});

test('filterSkillBodyForMode keeps ordinary rules that merely start with a mode word', () => {
  // A quoted value is required for a line to count as a worked example. Without
  // that, a plain rule bullet beginning "Full:" would vanish in every other mode.
  const body = [
    '- Full: an unquoted prose bullet that is really a rule.',
    '- ultra: "a real worked example, dropped in full mode"',
  ].join('\n');

  const full = filterSkillBodyForMode(body, 'full');
  assert.ok(full.includes('- Full: an unquoted prose bullet that is really a rule.'));
  assert.ok(!full.includes('a real worked example'));
});

test('filterSkillBodyForMode strips frontmatter and defaults an unknown mode', () => {
  const body = '---\nname: ponytail\n---\n\nthe body';
  const out = filterSkillBodyForMode(body, 'nonsense');
  assert.ok(!out.includes('name: ponytail'));
  assert.ok(out.includes('the body'));
});

test('review mode returns the pointer one-liner, not the ruleset', () => {
  const out = getPonytailInstructions('review');
  assert.match(out, /level: review/);
  assert.ok(out.includes('/ponytail-review'));
  assert.ok(!out.includes('## The ladder'));
});

test('a request for a mode with no skill body still yields the real ruleset', () => {
  // SKILL.md is present in the repo, so this is the normal path, not the
  // fallback: it proves the shipped skill body is what hosts actually receive.
  const out = getPonytailInstructions('full');
  assert.match(out, /^PONYTAIL MODE ACTIVE — level: full/);
  assert.ok(out.includes('## The ladder'));
  assert.ok(!out.includes('name: ponytail'));
});
