// Generate examples/*.md verbatim from a real benchmark run (output.json):
// each file shows the same task answered with no skill vs with ponytail, same model.
//   node benchmarks/generate-examples.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import loc from './loc.js';

const j = JSON.parse(readFileSync(new URL('./output.json', import.meta.url), 'utf8'));
const isHaiku = (id) => id.includes('haiku');

const meta = [
  [/validates email/, 'email-validation', 'Email Validation'],
  [/debounce/,        'debounce',         'Debounce'],
  [/sales\.csv/,      'csv-sum',          'CSV Sum'],
  [/countdown timer/, 'react-countdown',  'Countdown Timer'],
  [/rate limiting/,   'rate-limit',       'Rate Limiting'],
];

const pick = (re, armIdx) =>
  j.results.results.find((r) => isHaiku(r.provider.id) && r.promptIdx === armIdx && re.test(r.vars.task));

const rows = [];
for (const [re, slug, title] of meta) {
  const b = pick(re, 0), p = pick(re, 2);
  if (!b || !p) { console.log('MISS', slug, !!b, !!p); continue; }
  const bL = loc(b.response.output).score, pL = loc(p.response.output).score;
  const md = `# ${title}

**Task:** "${b.vars.task}"

Verbatim model output from a benchmark run — Claude Haiku 4.5, no-skill arm vs ponytail arm, temperature 1, source \`benchmarks/output.json\`. Reproduce: \`npx promptfoo@latest eval -c benchmarks/promptfooconfig.yaml\`.

## Without Ponytail — ${bL} lines of code

${b.response.output.trim()}

## With Ponytail — ${pL} lines of code

${p.response.output.trim()}

**${bL} → ${pL} lines of code** — same model, same prompt.
`;
  writeFileSync(new URL(`../examples/${slug}.md`, import.meta.url), md);
  rows.push([title, slug, bL, pL]);
  console.log('wrote examples/' + slug + '.md', bL, '->', pL);
}

const tbl = rows.map(([t, s, b, p]) => `| [${t}](${s}.md) | ${b} | ${p} |`).join('\n');

// Examples that exist on disk but come from an older, broader task list. They used to be
// orphaned: present in examples/, absent from this index, and not produced by this script,
// so a reader saw eleven files and an index of five. Listed here so the index stays complete
// (and survives regeneration, which rewrites this README wholesale).
const EXTRA = [
  ['Deep Clone', 'deep-clone'],
  ['Group By', 'group-by'],
  ['Infinite Scroll', 'infinite-scroll'],
  ['Modal Dialog', 'modal-dialog'],
  ['Number Formatting', 'number-formatting'],
  ['URL Params', 'url-params'],
];
const EXTRA_EXAMPLES = EXTRA.map(([t, s]) => `| [${t}](${s}.md) |`).join('\n');
const readme = `# Examples

Real model output, verbatim from benchmark runs — the same task answered by the same model
with no skill (\`## Without Ponytail\`) and with ponytail (\`## With Ponytail\`), so you can
compare side by side. Model: Claude Haiku 4.5, temperature 1, source \`benchmarks/output.json\`.

These are not hand-written. Reproduce them yourself:
\`npx promptfoo@latest eval -c benchmarks/promptfooconfig.yaml\`. Method, all three models, and
median-of-10 numbers: [../benchmarks/](../benchmarks/).

| Example | Without (LOC) | With (LOC) |
|---|--:|--:|
${tbl}

## Earlier, larger task set

Six more side-by-side examples, produced by a previous run of a broader task list. They are
kept because the output is still useful, but they are **not** part of the five-task config
above, so they carry no LOC comparison and the reproduce command does not regenerate them.

| Example |
|---|
${EXTRA_EXAMPLES}
`;
writeFileSync(new URL('../examples/README.md', import.meta.url), readme);
console.log('wrote examples/README.md');
