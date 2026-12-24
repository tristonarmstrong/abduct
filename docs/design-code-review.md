# Code review: contract

A job has a mode. `work` is the mode that Abduct always had. `review` reads a pull request and gives the user a review. This file is the contract between the engine (`src/`) and the UI (`web2/`). `design.md` has the rules for all jobs, and they apply here too.

## Rules

1. A review never changes code, never pushes, never approves, never requests changes and never merges.
2. Nothing goes to GitHub before the user selects "Post the review". What goes there is what the user kept.
3. Code decides the verdict from the findings. The model does not decide it.
4. A finding needs a command that shows it. Abduct runs the command itself in a clean container. A finding without such a proof says so.
5. A finding is a problem that the code of this PR has today. The reviewer must name the path that triggers it. A risk that needs future code is not a finding.

## Mode

- An issue link is always `work`.
- For a PR link the user chooses. `POST /api/drop` `{url, mode}`. `mode` is `work` or `review`. A PR link with no mode gives 400 `{error, choose: true}`: the UI then asks. An issue link with `review` gives 400 `{error}`.
- `Job.mode`: `work` or `review`. An old job file with no mode is `work`.
- A link that has an open job with the same mode gives that job. A PR can have one open job for each mode.
- `Job.verdict`: "" until the review ends, then `ready`, `conditions`, `blocked` or `open` (the review did not finish).

## Stages of a review

`read` → `setup` → `check` → `review` → `report`. There is no `work`, `ship` or `watch`, and nothing sends the job back.

| Stage | What |
|---|---|
| `read` | The PR, its linked issues, its earlier reviews and comments, and its CI state. The PR can come from a fork, can be a draft, and needs no push access. |
| `setup` | The clean clone and the box, with the code of the PR head. `patch.diff` is the diff from the merge base to the PR head. |
| `check` | The checks run on the PR. A check that fails there runs on the merge base too. If it also fails there, it is `known`. A failure does not stop the review. |
| `review` | An agent with a new context. Tools: `bash`, `read`, `finding`, `finish`. Before and after screenshots, if the change is visible, for the user only. |
| `report` | The card of kind `review`. Then post, fix or keep. |

## Finding

```json
{"id":"f1","severity":"hard","place":"this","title":"The total ignores the discount","text":"What is wrong, and its effect.",
 "fix":"The specific change.","path":"src/cart.ts","line":45,"proof":"shown","command":"npm test -- cart","output":"the last part of the output"}
```

- `severity`: `hard` (data loss, security hole, broken flow, significant defect), `soft` (a real, moderate concern), `nice` (small improvement).
- `place`: `this` (this PR) or `later` (a follow-up PR).
- `proof`: `shown` (the command failed with the PR, and did not fail on the base), `old` (it fails on the base too), `none` (no command can show it). With `none`, `output` has the reason.
- A finding on a line that the PR wrote is never `old`. A command about new code also fails on the base, because the new code is absent there.
- `path` can be "" and `line` can be 0.
- A `hard` finding with the proof `old` becomes `soft` and `later`: the PR did not cause it.
- 12 findings maximum. Text has one paragraph.

Verdict: a `hard` finding gives `blocked`. A `soft` finding with `this` gives `conditions`. Else `ready`. A failed check that is not `known` gives at least `conditions`. If the reviewer did not call `finish`, the verdict is `open`, except when a `hard` finding makes it `blocked`.

## Events

| Type | Fields | Saved |
|---|---|---|
| `finding` | `value: Finding` (a finding with the same `id` replaces the old one) | yes |
| `verdict` | `verdict`, `text` (one or two sentences), `not_tested` (a sentence or ""), `commit` (the reviewed commit) | yes |

The `stage` events use the stage name `report`. The event `shots` is as before.

## Card

The card of kind `review` has the normal fields and `review`:

```json
{"kind":"review","title":"Not ready to merge","body":"The verdict text","options":[...],
 "review":{"verdict":"blocked","not_tested":"...","commit":"abc...","findings":[Finding]}}
```

Options: `post` "Post the review", `fix` "Fix these" (only if there is a finding and Abduct can push to the PR branch), `keep` "Keep it private". `post` is recommended. With no findings, `keep` is recommended.

`POST /api/answer` `{card, choice, text, skip}`: `skip` is a list of finding ids that the user removed. It counts for `post` and `fix`. An unknown id gives 400. `fix` with no finding left gives 400.

- `post`: one GitHub review with the event `COMMENT`, on the reviewed commit. A finding with a line of the diff is a comment on that line. The others are in the text. If the PR has newer commits, the text says which commit it is about. If GitHub refuses the lines, all findings go into the text. A hidden mark makes sure that there is never a second review. The job is `done`, `now` is "The review is on GitHub", and `pr_url` is the PR.
- `fix`: the same job changes to the mode `work`, starts again at `read`, and has the findings that the user kept as its task. The event `note` says so. The job keeps its costs.
- `keep`: the job is `done`, and `now` is "The review is ready".

The verdict in the text on GitHub counts only the findings that the user kept, and the failed checks. If the user removed a finding, the sentences of the model (`text` and `not_tested`) are not there, because they can tell something about it.

## The text on GitHub

```
**Not ready to merge.** One or two sentences.

**Hard blockers**
- **Short title.** What is wrong, and its effect. `src/cart.ts:45`. The fix.

**Soft blockers**
**Nice-to-have**

**Not tested:** ...

👽 Reviewed by Abduct. A person chose what to post.
```

Empty groups are not there. `**Ready with conditions.**` and `**Ready to merge.**` are the other verdicts, and `**The review is not complete.**` for `open`. The titles of the card are the same. The first line names the checks that fail and are not `known`. A `later` finding says "(follow-up PR)", and a finding with the proof `none` says "(no command shows it)". A comment on a line starts with the severity: `**Hard blocker: Short title.**`.

## Limits

60 turns, 20 minutes and 0.30 USD for the reviewer. At a limit, the findings until then stay, and the card opens.
