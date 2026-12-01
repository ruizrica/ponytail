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

// --- host detection: the same hook, six different output shapes ---

function activateAs(ctx, env, cwd = ctx.cfg) {
  return spawnSync(process.execPath, [path.join(root, 'hooks', 'ponytail-activate.js')], {
    cwd,
    env: {
      // An explicit env, not a spread of process.env: a stray PLUGIN_DATA or
      // CURSOR_VERSION in the developer shell would silently switch hosts and
      // make every case below measure the same branch.
      PATH: process.env.PATH,
      HOME: ctx.dir,
      USERPROFILE: ctx.dir,
      CLAUDE_CONFIG_DIR: ctx.cfg,
      ...env,
    },
    encoding: 'utf8',
  });
}

test('native Claude gets raw stdout, and the mode flag records the level', () => {
  const ctx = freshHome();
  const r = activateAs(ctx, {});
  assert.match(r.stdout, /^PONYTAIL MODE ACTIVE — level: full/);
  assert.equal(fs.readFileSync(path.join(ctx.cfg, '.ponytail-active'), 'utf8'), 'full');
});

test('off via PONYTAIL_DEFAULT_MODE clears the flag instead of injecting a ruleset', () => {
  // activate reads the default mode (env -> config -> full), not the flag file.
  const ctx = freshHome();
  fs.writeFileSync(path.join(ctx.cfg, '.ponytail-active'), 'ultra');
  const r = activateAs(ctx, { PONYTAIL_DEFAULT_MODE: 'off' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!hasRuleset(r.stdout), 'off must not inject the ruleset');
  assert.ok(!fs.existsSync(path.join(ctx.cfg, '.ponytail-active')), 'off must clear the flag');
});

test('codex gets the systemMessage JSON shape and its flag under PLUGIN_DATA', () => {
  const ctx = freshHome();
  const pd = path.join(ctx.dir, 'codex-data');
  fs.mkdirSync(pd, { recursive: true });
  const r = activateAs(ctx, { PLUGIN_DATA: pd });
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.systemMessage, 'PONYTAIL:FULL');
  assert.ok(parsed.hookSpecificOutput, 'codex context must ride in hookSpecificOutput');
  assert.ok(fs.existsSync(path.join(pd, '.ponytail-active')), 'codex state lives in PLUGIN_DATA');
});

test('copilot gets additionalContext', () => {
  const ctx = freshHome();
  const cp = path.join(ctx.dir, 'copilot-data');
  fs.mkdirSync(cp, { recursive: true });
  const parsed = JSON.parse(activateAs(ctx, { COPILOT_PLUGIN_DATA: cp }).stdout);
  assert.ok(parsed.additionalContext, 'copilot reads additionalContext on SessionStart');
});

test('cursor without a workspace rule is treated as a normal hook run', () => {
  // Cursor always parses stdout as JSON (raw text would be a parse error), so the
  // ruleset arrives inside additional_context.
  const ctx = freshHome();
  const parsed = JSON.parse(activateAs(ctx, { CURSOR_VERSION: '0.50.0' }, ctx.dir).stdout);
  assert.match(parsed.additional_context, /^PONYTAIL MODE ACTIVE — level: full/);
  // Cursor keeps its state in ~/.cursor, like every other Cursor-related write
  // (see stateDirs() and scripts/uninstall.js), not in the Claude config dir.
  assert.equal(
    fs.readFileSync(path.join(ctx.dir, '.cursor', '.ponytail-active'), 'utf8'),
    'full',
  );
});

test('cursor with the always-on rule gets a notice instead of a second copy', () => {
  const ctx = freshHome();
  const ws = path.join(ctx.dir, 'ws');
  fs.mkdirSync(path.join(ws, '.cursor', 'rules'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.cursor', 'rules', 'ponytail.mdc'), '# rule');
  const parsed = JSON.parse(activateAs(ctx, { CURSOR_VERSION: '0.50.0' }, ws).stdout);
  assert.ok(parsed.additional_context, 'cursor reads additional_context');
  assert.match(parsed.additional_context, /already carries the ponytail ruleset/);
  assert.ok(!fs.existsSync(path.join(ctx.cfg, '.ponytail-active')), 'the rule owns the level, so no flag');
});
