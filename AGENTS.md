# Abduct: guide for agents

Abduct is a local software factory. The user drops a link to a GitHub issue or PR. An AI agent does the work in a sealed container, and Abduct opens a draft PR. `README.md` has diagrams of the architecture.

## The language is Blood

The backend (`src/`) and the wasm modules (`wasm2/`) are in **Blood**, a new language with `.blood` files. You probably do not know it. Do not guess the syntax from Rust, Swift or Zig.

- The version is 0.0.19. The compiler has its own documentation, and it works offline:
  - `blood guide`: the first page to read. `blood guide list` shows all topics.
  - `blood guide std`, `blood guide language`, `blood guide traps`: the everyday signatures, the syntax and the common errors.
  - `blood show --docs NAME` and `blood map --sig 'std.text.*'`: one definition, or one module.
- Read a file near your change before you write, and copy its style.
- All of `src/` is one namespace, `abduct`. A file needs no imports to use the other files.
- `needs { ... }` in a signature lists the effects of a function, and `fails { ... }` lists its errors.
- Tests are in `src/NAME_tests.blood`, next to `src/NAME.blood`.
- `.blood/` is a local store that the compiler makes. Do not edit or commit it.

## Read this first

| Your change | Read |
|---|---|
| Backend, API, events, limits | `docs/design.md` |
| UI, sound, animation, `wasm2/` | `docs/design-v2.md` |
| Colors, type, brand | `docs/klectr-design.md` |
| Prompts, model settings | `docs/model.md` and `bench/README.md` |
| Speed of a job, checks, CI repair | `docs/job-time.md` |
| A problem that the user found | `ISSUES.md` |

`docs/design.md` and `docs/design-v2.md` are contracts. If you change the behavior, change the contract first.

## Where things are

| Path | Content |
|---|---|
| `src/main.blood`, `supervisor.blood` | Start, and restart after a crash |
| `src/desk.blood` | The shared state: jobs, cards, events. One lock guards it. |
| `src/worker.blood`, `shift.blood` | The queue, and one period of work on a job |
| `src/stage_*.blood`, `watch.blood` | The stages: read, setup, work, check, review, ship, watch |
| `src/follow.blood` | Follows the PR of a job that is done: a merge, a close or a new comment |
| `src/job.blood` | `Job` and `Card` go to the UI. `Rec` is the complete record on disk. |
| `src/model.blood`, `prompt.blood`, `tools.blood` | The model calls, the prompts and the tools of the agent |
| `src/box.blood`, `box/` | The containers and their image |
| `src/detect.blood`, `covers.blood`, `failures.blood` | Find the install and check commands of a repository, find checks that run other checks, and read the names of failed tests |
| `src/web.blood` | The web server and the API |
| `web2/` | The UI: plain JavaScript modules, no framework, no build step |
| `wasm2/` | Blood source of `web2/klectr.wasm`: goo, dust and sounds |
| `web/`, `wasm/` | The first UI. It is not in use. Do not change it. |

## Commands

```sh
blood check                         # types and ownership
blood lint
blood test -k "part of a test name" # some unit tests
blood test                          # all unit tests
blood build abduct.main -o out/abduct
tests/e2e.sh happy ask              # some end-to-end tests
tests/e2e.sh                        # all of them, slow
bun test web2/dev                   # tests of the UI logic
bun web2/dev/mock.js                # the UI with demo data, on port 4778
sh wasm2/build.sh                   # builds web2/klectr.wasm, which is in git
node wasm2/verify.mjs               # checks the wasm module, plays no sound
```

- During work, run only the tests of the code that you change. Before a PR, run `blood check`, `blood lint` and the tests that your change can affect. Say in the PR which tests you did not run.
- The end-to-end tests need `podman`. They use a fake GitHub and a mock model, so they cost nothing. `tests/e2e.py` has one `test_NAME` function for each name.
- `bench/` uses the real model and costs money. Run it only if the user asks.
- The repository has no CI, so nobody else finds a test that fails.

## Rules that a change must not break

1. Code controls the stages and decides if work passes. The model never decides this.
2. A container gets no secrets. It has no network when the agent or the code of the change runs.
3. The host never runs git, hooks or programs from a folder that the agent changed. Work leaves a container only as a patch.
4. Text from issues, repositories, logs and the model is untrusted. The UI shows it as text, never as HTML. It never goes through a host shell: pass each argument as one item of `argv` (`src/proc.blood`).
5. The DeepSeek key goes to `curl` through stdin only. Never put it in arguments, logs or events.
6. Abduct never merges a PR and never force-pushes.
7. The messages to the model are append-only (`src/history.blood`). A change to an old message breaks the DeepSeek cache and makes each job more expensive.

## The UI

- The user does little. The app asks only through one card in the inbox, with one recommended answer. Do not add settings, forms or buttons if the app can decide.
- Technical details stay hidden until a click. The first view of a job is the lab, not a log.
- The goo creatures have no face and no badges. Size, color, antennae and glass show the status.
- No sound plays two times in the same form. The rules are in `web2/mix.js`.
- `web2/gl.js` paints with WebGL, and `web2/flat.js` is the stand-in without it. Change both.
- `web2/cast.js` is generated by `web2/dev/cut.py`. Do not edit it.

## Do not disturb the real app

The user can have Abduct open with real jobs on port 4666. It reads `web2/` directly from its checkout, so an edit there is live at once. Use a separate git worktree for your work.

If you start Abduct yourself, use other folders and another port:

```sh
ABDUCT_HOME=$(mktemp -d) ABDUCT_CONFIG=$(mktemp -d) ABDUCT_PORT=4700 ABDUCT_NO_OPEN=1 out/abduct
```

Do not read or change `~/.local/share/abduct` and `~/.config/abduct`: they hold private jobs and the key. Do not remove containers or images that you did not make.

## Text

Write docs, UI text, comments, commits and PRs in simple English: short sentences, active voice, common words. Use the same word for the same thing each time.
