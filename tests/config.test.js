#!/usr/bin/env node
// The boolean opt-ins were two hand-kept copies of the same env-parsing logic.
// They are now one shared helper; these tests pin the contract that made the
// copy-paste dangerous — "0" and "false" mean OFF, which a plain Boolean()
// would get wrong.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getQuietStartup, getHideStatus } = require('../hooks/ponytail-config');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponytail-flag-'));
process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }));

const configDir = path.join(temp, 'config');
fs.mkdirSync(path.join(configDir, 'ponytail'), { recursive: true });
const configPath = path.join(configDir, 'ponytail', 'config.json');

function withEnv(vars, fn) {
  const saved = {};
  for (const key of Object.keys(vars)) {
    saved[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

// No config file, no env: both opt-ins default off.
withEnv({ XDG_CONFIG_HOME: configDir, PONYTAIL_QUIET_STARTUP: undefined, PONYTAIL_HIDE_STATUS: undefined }, () => {
  assert.equal(getQuietStartup(), false);
  assert.equal(getHideStatus(), false);
});

// The spellings that must read as OFF. "0" is the one a Boolean() gets wrong.
for (const off of ['', '0', 'false', 'no', 'FALSE', ' 0 ']) {
  withEnv({ PONYTAIL_QUIET_STARTUP: off, PONYTAIL_HIDE_STATUS: off }, () => {
    assert.equal(getQuietStartup(), false, `PONYTAIL_QUIET_STARTUP=${JSON.stringify(off)} must be off`);
    assert.equal(getHideStatus(), false, `PONYTAIL_HIDE_STATUS=${JSON.stringify(off)} must be off`);
  });
}

for (const on of ['1', 'true', 'yes', 'anything']) {
  withEnv({ PONYTAIL_QUIET_STARTUP: on, PONYTAIL_HIDE_STATUS: on }, () => {
    assert.equal(getQuietStartup(), true, `PONYTAIL_QUIET_STARTUP=${on} must be on`);
    assert.equal(getHideStatus(), true, `PONYTAIL_HIDE_STATUS=${on} must be on`);
  });
}

// Env wins over the config file, in both directions.
fs.writeFileSync(configPath, JSON.stringify({ quietStartup: true, hideStatus: true }));
withEnv({ XDG_CONFIG_HOME: configDir, PONYTAIL_QUIET_STARTUP: undefined, PONYTAIL_HIDE_STATUS: undefined }, () => {
  assert.equal(getQuietStartup(), true, 'config quietStartup: true must be honoured');
  assert.equal(getHideStatus(), true, 'config hideStatus: true must be honoured');
});
withEnv({ XDG_CONFIG_HOME: configDir, PONYTAIL_QUIET_STARTUP: '0', PONYTAIL_HIDE_STATUS: '0' }, () => {
  assert.equal(getQuietStartup(), false, 'env "0" must override config true');
  assert.equal(getHideStatus(), false, 'env "0" must override config true');
});

// Config values that are not exactly true must not enable the opt-in.
fs.writeFileSync(configPath, JSON.stringify({ quietStartup: 'yes', hideStatus: 1 }));
withEnv({ XDG_CONFIG_HOME: configDir, PONYTAIL_QUIET_STARTUP: undefined, PONYTAIL_HIDE_STATUS: undefined }, () => {
  assert.equal(getQuietStartup(), false, 'only the boolean true enables quietStartup');
  assert.equal(getHideStatus(), false, 'only the boolean true enables hideStatus');
});

// The two opt-ins are independent: one must never read the other's variable.
fs.rmSync(configPath, { force: true });
withEnv({ XDG_CONFIG_HOME: configDir, PONYTAIL_QUIET_STARTUP: '1', PONYTAIL_HIDE_STATUS: undefined }, () => {
  assert.equal(getQuietStartup(), true);
  assert.equal(getHideStatus(), false, 'quietStartup must not leak into hideStatus');
});

test('boolean opt-ins: env semantics, config fallback, and independence', () => {
  assert.ok(true, 'assertions above ran at load');
});
