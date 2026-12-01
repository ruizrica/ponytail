#!/usr/bin/env node
// The robustness audit compares two arms sample by sample. Each arm drops its
// own failed samples, so the denominators differ — the comparison must be on
// rates. Comparing raw counts reported 9/9 as a regression against 10/10.

const test = require('node:test');
const assert = require('node:assert/strict');

const { isRegression } = require('../benchmarks/robustness-audit');

test('equal rates with different sample counts are not a regression', () => {
  // This is the bug: 9/9 (100%) vs 10/10 (100%) used to flag a regression
  // because 9 < 10, purely from one arm losing a sample to an error.
  assert.equal(isRegression({ pass: 10, n: 10 }, { pass: 9, n: 9 }), false);
  assert.equal(isRegression({ pass: 5, n: 5 }, { pass: 3, n: 3 }), false);
  assert.equal(isRegression({ pass: 0, n: 10 }, { pass: 0, n: 5 }), false);
});

test('a genuinely lower rate is a regression', () => {
  assert.equal(isRegression({ pass: 10, n: 10 }, { pass: 9, n: 10 }), true);
  assert.equal(isRegression({ pass: 10, n: 10 }, { pass: 8, n: 10 }), true);
  // 4/10 (40%) -> 3/9 (33%)
  assert.equal(isRegression({ pass: 4, n: 10 }, { pass: 3, n: 9 }), true);
});

test('a higher rate is never a regression, even with fewer samples', () => {
  assert.equal(isRegression({ pass: 4, n: 10 }, { pass: 4, n: 4 }), false);
  assert.equal(isRegression({ pass: 8, n: 10 }, { pass: 9, n: 10 }), false);
});

test('an arm with no usable samples cannot support a regression claim', () => {
  assert.equal(isRegression({ pass: 0, n: 0 }, { pass: 0, n: 5 }), false);
  assert.equal(isRegression({ pass: 5, n: 5 }, { pass: 0, n: 0 }), false);
});

test('importing the module does not spend API calls', () => {
  // The audit's API path is guarded behind require.main; if that regressed, this
  // test file would hang or throw rather than run in milliseconds.
  assert.equal(typeof isRegression, 'function');
});
