# Examples

Real model output, verbatim from benchmark runs, the same task answered by the same model
with no skill (`## Without Ponytail`) and with ponytail (`## With Ponytail`), so you can
compare side by side. Model: Claude Haiku 4.5, temperature 1, source `benchmarks/output.json`.

These are not hand-written. Reproduce them yourself:
`npx promptfoo@latest eval -c benchmarks/promptfooconfig.yaml`. Method, all three models, and
median-of-10 numbers: [../benchmarks/](../benchmarks/).

| Example | Without (LOC) | With (LOC) |
|---|--:|--:|
| [Email Validation](email-validation.md) | 75 | 3 |
| [Debounce](debounce.md) | 116 | 10 |
| [CSV Sum](csv-sum.md) | 20 | 3 |
| [Countdown Timer](react-countdown.md) | 267 | 9 |
| [Rate Limiting](rate-limit.md) | 128 | 10 |

## Earlier, larger task set

Six more side-by-side examples, produced by a previous run of a broader task list. They are
kept because the output is still useful, but they are **not** part of the five-task config
above, so they carry no LOC comparison and the reproduce command does not regenerate them.

| Example |
|---|
| [Deep Clone](deep-clone.md) |
| [Group By](group-by.md) |
| [Infinite Scroll](infinite-scroll.md) |
| [Modal Dialog](modal-dialog.md) |
| [Number Formatting](number-formatting.md) |
| [URL Params](url-params.md) |
