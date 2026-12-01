// Regression guard for loc.js comment handling. Run: node loc.test.js
const assert = require('assert');
const loc = require('./loc.js');

const score = (src) => loc(src).score;

let pass = 0;
const cases = [
  // /* ... */ block comments must not count as code, whether or not the
  // continuation lines are *-aligned (the old filter only caught JSDoc style).
  ['plain block comment not counted', score('```js\nfunction f() {\n  /* explain\n     the rest */\n  return 1;\n}\n```'), 3],
  ['jsdoc block comment not counted', score('```js\nfunction g() {\n  /*\n   * explain\n   */\n  return 2;\n}\n```'), 3],
  ['inline block comment keeps its code line', score('```js\nconst x = 1; /* note */\nconst y = 2;\n```'), 2],
  ['line comments still stripped', score('```js\n// header\nconst x = 1;\n```'), 1],
  ['plain code unchanged', score('```js\nconst a = 1;\nconst b = 2;\n```'), 2],
  ['CRLF fences parsed correctly (#339)', score('```js\r\nconst a = 1;\r\nconst b = 2;\r\n```'), 2],
  // Pinned known asymmetry, not an endorsement: block comments are stripped but a
  // Python docstring is counted as code. Changing either number below changes the
  // headline metric and invalidates the published results, so it must be a
  // deliberate, documented decision rather than a refactor side effect.
  ['python docstring counts as code (known asymmetry)',
    score('```python\ndef f():\n    """doc\n    more doc\n    """\n    return 1\n```'), 5],
  ['js docstring-equivalent block comment does not count',
    score('```js\nfunction f() {\n  /**\n   * doc\n   */\n  return 1;\n}\n```'), 3],
];
for (const [name, got, want] of cases) {
  assert.strictEqual(got, want, `FAILED: ${name} (got ${got}, want ${want})`);
  console.log(`ok - ${name}`);
  pass++;
}
console.log(`\n${pass}/${cases.length} passed`);
