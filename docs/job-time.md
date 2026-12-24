# Where the time of a job goes

Issue 18 asked why one job took 90 minutes for a small change (2 files, 77 lines added, 11 removed). This file has the answer. The repository is a private Laravel and Vue application with a large test suite.

## Answer

The model was fast. It used about 5 of the 90 minutes. **The checks of the repository used 62 minutes**, because Abduct and the agent ran the same slow checks 4 times. A part of this work was not necessary.

## Measurements

| Part | Minutes | What happened |
|---|---|---|
| Setup | 18.2 | 16.6 minutes for all checks on the old code (the baseline) |
| Work | 15.7 | 13.6 minutes for the same checks, which the agent ran itself |
| Check | 18.5 | All checks in a clean container |
| Review and ship | 1.9 | No problem found |
| First CI run | 9.9 | One CI check failed |
| Repair of the CI | 25.6 | 13.4 minutes for all checks, 10 minutes of wait for the user, 2 minutes for the agent |

One round of checks:

| Check | Minutes | Remark |
|---|---|---|
| `npm run build` | 0.2 to 0.4 | |
| `npm run test` | 2.0 to 2.8 | |
| `npm run lint` | 2.1 to 3.4 | |
| `composer test` | 6.6 to 8.1 | Runs `npm run test` again, then the PHP tests |
| `composer lint` | 2.5 to 3.9 | Runs `npm run lint` again, after the PHP lint |

The times come from the events of one job. Other programs used the same computer, so they are not exact. A second job in the same repository took 53 minutes, with 29 minutes of checks. Jobs in small repositories took 2 to 26 minutes, and their checks took less than 1 minute.

## What was necessary

- **The check in a clean container.** This is the proof that the change works.
- **The review.** It took less than 2 minutes.
- **The wait for the CI.** GitHub needs this time.

## What was not necessary

1. **The PHP tests never ended.** Composer stops each script after 300 seconds. The PHP tests need more time, so Composer stopped them in each round. Abduct then saw a check that "failed before the change too" and ignored it. This cost 5 minutes for each run and tested nothing. The text of the PR said that the check failed before, but not that it did not end. **This is a fault in the result, not only in the time.**
2. **Two checks ran two times in each round.** `composer test` contains `npm run test`, and `composer lint` contains `npm run lint`. This cost 16 minutes in 3 rounds.
3. **The agent ran all checks before `done`.** Abduct ran the same checks directly after that. The prompt tells the agent to do this ("Run the checks of the repository").
4. **The baseline ran before the work.** Abduct needs it only if a check fails after the change.
5. **The CI repair could not help.** The CI check that failed makes a preview site, and a request to an external service failed. The change did not cause this. Abduct started a full repair round.
6. **The diff rules came after the checks.** In the repair, the agent changed a file in `.github/`. This always needs an answer from the user. Abduct ran 13 minutes of checks first, and the user then said no.

## What we changed

These rules know tools, not projects. They work for each repository.

- **Checks that run other checks.** Abduct reads the scripts of npm, pnpm, yarn, bun, Composer and make. If a check passes, the checks inside it do not run again. If it fails, they run. This would save 16 minutes in this job.
- **The diff rules come before the checks.** This would save 13 minutes in this job.
- **The time limit of Composer is off.** This saves no time. The PHP tests can now need more time than before, but they give a result. If they need more than 10 minutes on the old code, Abduct does not use that check, and the PR says so.
- **A failure that Abduct cannot read has its own text.** The PR says that the check proves nothing. This also protects against the time limits of tools that we do not know.

We did not measure the same job again. The numbers come from the times of the old job.

## Other ideas

None of these is done. Measure them with `bench/` first, because they can make the result worse.

| Idea | Saves in this job | Risk |
|---|---|---|
| Tell the agent to run only the tests near its change | Up to 14 minutes | A fault can need one more round. |
| Run the baseline of a check only after that check fails | Up to 17 minutes | The agent does not know at the start which checks fail. |
| Ask the user before a repair if the CI failure does not look like a fault of the change | Up to 26 minutes | It is hard to be sure. |

These numbers overlap, so do not add them.
