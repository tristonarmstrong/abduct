# DeepSeek Flash: what we learned

Measured on 2026-12-23 with `deepseek-flash` on real issues from popular Python, Go and JavaScript projects. The samples are small. Read the numbers as hints, not as proof.

## Results

| Setup | Hard issues that pass all fair tests |
|---|---|
| Old prompt, effort `high`, no review | 4 of 9 |
| Old prompt, effort `max` | 6 of 10 |
| New prompt, effort `max`, patch before the review | 6 of 10 |
| New prompt, effort `max`, patch after the review with tools | 7 of 10 |

- One run for each issue, so a difference of 1 or 2 issues can be chance.
- The last three rows have the same 10 issues. One of the old `max` runs had the old blind review.
- The new prompt shows no gain in this number. The new prompts also came from faults on these same issues. A test on new issues is still necessary.
- On 12 easier issues, 10 passed the tests of the maintainers. The other two (`pluggy`, `pflag`) pass our fair tests: the tests of the maintainers check things that the issue does not ask for. One more run ended in a crash of Factory, which is fixed.

## Lessons

1. **It sees risks and then ignores them.** In 6 of 9 real misses, the model wrote about the fault in its thinking, then decided that the case was unlikely. In 18 of 21 runs it guessed what hidden tests check. The prompt now says: run it, do not guess.
2. **Its misses are small.** A failed hard issue usually fails 1 of 6 to 8 tests: a second code path, or a nearby input that worked before.
3. **A reviewer that cannot run code is a waste.** It thought for up to 22 minutes, cost up to 80% of a job, and found nothing in 12 runs. The reviewer with tools found problems in 4 of 10 runs, each with a command that shows it, in 2 to 8 minutes.
4. **It prefers `bash` to the `edit` tool.** Factory makes the diffs for the live view from the patch.
5. **Long answers are normal.** Never cut them. `max_tokens` is 256000, and `length` is a failure.
6. **It never asked a question** in the hard runs, also when an issue had two meanings.

## Next ideas

- Two or three independent attempts, then a choice by tests and by the reviewer. Papers show the largest gain here, but it multiplies time and cost.
- Make it use `ask` when the issue has two meanings.
