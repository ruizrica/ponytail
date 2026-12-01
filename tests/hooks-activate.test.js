#!/usr/bin/env node
// ponytail-activate.js runs on every session start and cannot be allowed to fail:
// a crash or a hang there breaks the session, not just the badge. Two of its
// branches had no coverage at all — the statusline-nudge block (the flag that
// makes the offer appear at most once) and the unsafe-install-path fallback.
//
// The cases below were all verified by hand before being pinned: the ruleset must
// be emitted in every one of them, and an unreadable settings.json must not crash
// or mark the nudge as delivered.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');

function freshHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-activate-'));
  const cfg = path.join(dir, 'cfg');
  fs.mkdirSync(cfg, { recursive: true });
  return { dir, cfg, flag: path.join(cfg, '.ponytail-statusline-nudged') };
}

function activate(ctx, extraEnv = {}) {
  return spawnSync(process.execPath, [path.join(root, 'hooks', 'ponytail-activate.js')], {
    env: {
      ...process.env,
      HOME: ctx.dir,
      USERPROFILE: ctx.dir,
      CLAUDE_CONFIG_DIR: ctx.cfg,
      PLUGIN_DATA: '',
      COPILOT_PLUGIN_DATA: '',
      QODER_SESSION_ID: '',
      CURSOR_VERSION: '',
      ...extraEnv,
    },
    encoding: 'utf8',
  });
}

const hasRuleset = (out) => out.includes('PONYTAIL MODE ACTIVE');
const hasNudge = (out) => out.includes('STATUSLINE SETUP NEEDED');

test('first session emits the ruleset and offers the statusline once', () => {
  const ctx = freshHome();
  const r = activate(ctx);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(hasRuleset(r.stdout), 'the ruleset must be injected on session start');
  assert.ok(hasNudge(r.stdout), 'the first session should offer statusline setup');
  assert.ok(fs.existsSync(ctx.flag), 'the nudge flag must be recorded so it is not repeated');
});

test('later sessions emit the ruleset without nagging again', () => {
  const ctx = freshHome();
  assert.equal(activate(ctx).status, 0);
  const second = activate(ctx);
  assert.equal(second.status, 0);
  assert.ok(hasRuleset(second.stdout));
  assert.ok(!hasNudge(second.stdout), 'the statusline offer must not repeat every session');
});

test('a configured statusline is left alone', () => {
  const ctx = freshHome();
  fs.writeFileSync(
    path.join(ctx.cfg, 'settings.json'),
    JSON.stringify({ statusLine: { type: 'command', command: 'bash /x/ponytail-statusline.sh' } }),
  );
  const r = activate(ctx);
  assert.ok(hasRuleset(r.stdout));
  assert.ok(!hasNudge(r.stdout), 'no offer when a statusline is already configured');
  assert.ok(!fs.existsSync(ctx.flag), 'the nudge flag must not be consumed when nothing was offered');
});

test('an unreadable settings.json still starts the session and does not mark the offer delivered', () => {
  const ctx = freshHome();
  fs.writeFileSync(path.join(ctx.cfg, 'settings.json'), 'not json at all');
  const r = activate(ctx);
  assert.equal(r.status, 0, 'a malformed settings.json must never break session start');
  assert.ok(hasRuleset(r.stdout), 'the ruleset must still be injected');
  assert.ok(!fs.existsSync(ctx.flag), 'a file we could not read is not a declined offer');
});

test('a BOM-prefixed settings.json is read, not treated as malformed', () => {
  // Windows editors prepend a BOM; JSON.parse chokes on it without stripping.
  const ctx = freshHome();
  fs.writeFileSync(
    path.join(ctx.cfg, 'settings.json'),
    '\uFEFF' + JSON.stringify({ other: 1 }),
  );
  const r = activate(ctx);
  assert.ok(hasRuleset(r.stdout));
  assert.ok(hasNudge(r.stdout), 'a BOM is not a reason to skip the offer');
});
