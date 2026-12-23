# Factory: design contract

Factory is a local software factory. The user drops a GitHub issue or PR link. Factory does the work and opens a draft PR. The user writes no code. The user acts only when the inbox has a card.

This file is the contract between the backend (`src/`), the UI (`web/`) and the wasm module (`wasm/`). Change the contract here first.

## Rules

1. Code controls the stages. The model works inside a stage. There is one agent for each job, not a team.
2. Code decides if work passes: build, tests, lint and diff rules. The model does not decide this.
3. The container has no secrets. During agent work it has no network.
4. The host never runs git, hooks or programs from a checkout that the agent changed. Work leaves the container only as a patch. The host applies the patch to its own clean clone.
5. Text from issues, comments, repositories and the model is untrusted. The UI shows it as text, never as HTML.
6. The app asks rarely. A card has one question, 2 to 4 answers and one recommended answer.
7. Factory never merges a PR and never force-pushes.

## Processes

- `factory`: one Blood binary. It serves the UI from `web2/` (`FACTORY_WEB` selects another folder). It serves the UI on `127.0.0.1:4666`, runs the queue and runs the agent loop.
- `curl`: a child process for each model call. Blood TLS is not audited, so the key must not use it. The key goes to `curl` through stdin (`-K -`), never through argv. The request body goes through a 0600 file.
- `gh` and `git`: child processes on the host. Hooks are off (`core.hooksPath=/dev/null`).
- `podman`: one container for each job, plus one clean container for the check stage.

One job runs at a time. Others wait in the queue.

## Files

- `~/.config/factory/key`: DeepSeek key, mode 0600. `DEEPSEEK_API_KEY` overrides it.
- `~/.local/share/factory/token`: session token, mode 0600.
- `~/.local/share/factory/jobs/<id>/`: `job.json`, `events.jsonl` (append-only), `messages.jsonl` (model history), `patch.diff`, `repo/` (clean clone).

After a restart, a job that was `working` starts again from its last saved message, or from the start of its stage if its container is gone.

Overrides for tests: `FACTORY_REVIEW` (`off`, `blind`, `tools`), `FACTORY_REVIEW_MS`, `FACTORY_EFFORT`, `FACTORY_MAX_TOKENS`, `FACTORY_HOME`, `FACTORY_CONFIG`, `FACTORY_PORT`, `FACTORY_MODEL_URL`, `FACTORY_GH` (path of a `gh` replacement), `FACTORY_NO_OPEN=1`.

## Crashes

The program that the user starts is a small supervisor. It starts the app as a child (`--child`) and starts it again after a crash, 5 times in 10 minutes maximum. `crash.log` has the reasons. A job that was active in 3 crashes becomes `failed`.

A check that fails on the base is `known`. Factory reads the names of the failed tests, and a test that fails now but not on the base still blocks.

## Stages

| Stage | Who | What |
|---|---|---|
| `read` | code | `gh` reads the issue or PR, its comments and its links. Code checks: open, not done by another open PR, push access. |
| `setup` | code | Clean clone. Public submodules. Container from `localhost/factory-box:<hash of the Containerfile>`. Dependency install with network (lockfile detection). Then the network is removed. Checks run once on the base to get a baseline. |
| `work` | agent | Free tool loop: understand, reproduce, change, test. |
| `check` | code | New clean container, base plus patch. Runs the checks. Applies the diff rules. A failure goes back to `work` with the output, 3 rounds maximum. |
| `review` | agent, new context | Tries to break the change in a clean container with no network. Each problem needs a command that shows it. Factory runs the command itself. Limits: 40 turns, 10 minutes, 0.15 USD. Problems go back to `work` one time, and the next `check` goes directly to `ship`. |
| `ship` | code | Applies the patch to the clean clone, commits, pushes branch `factory/<number>-<slug>`, opens a draft PR. For a PR link, it pushes to the PR branch and adds one comment. |
| `watch` | code | Follows the CI of the PR. See "Watch". |

Diff rules that open a card: an existing test file changes or disappears; a file under `.github/` changes; more than 800 changed lines.

Checks: detect from `package.json` scripts (`test`, `lint`, `typecheck`, `build`), Cargo, Go, Composer, pytest, Makefile `test`, `package.blood`. If nothing is found, there are no checks and the PR body says so. A check that fails on the base too does not block, and the PR body says so.

## Setup faults

If an install command fails, Factory does not continue silently. The agent would work with a broken base.

1. Factory tries the documented fallback of that tool one time (for Composer: `--ignore-platform-reqs`; for npm: `npm install`).
2. If that fails too, a `trouble` card opens with the last lines of the output. The options are: continue without the dependencies, try again, stop. Try again is the recommended option.

The box has the PHP extensions that common Laravel applications need.

## Watch

After `ship`, the job has the status `watching` and the stage `watch`. A job that watches does not block the queue.

- Factory reads the checks of the PR head commit every 30 seconds with `gh`.
- No checks after 3 minutes: the job is `done`.
- All checks pass (or are skipped or neutral): the job is `done`.
- A check fails: Factory reads the log of the failed steps (the last 12 KB, untrusted text). A check that also fails on the base commit is `known` and does not count. If other checks fail, the job goes back to `work` with the log, then `check`, then a normal push to the same branch. Never a force-push. 2 rounds maximum.
- After 2 rounds, or if the log cannot be read, a `trouble` card opens: leave the PR as it is (recommended), or try again.
- A check waits for a person (`action_required`), or CI still runs after 60 minutes: the job is `done` with a note.
- The PR is closed or merged, or the branch has a commit that Factory did not push: Factory stops the watch, and the job is `done` with a note. It never writes over the work of a person.
- `stop` ends the watch. The PR stays.
- A restart continues the watch.

The CI checks use the `check` event with the field `where: "ci"`. Local checks have `where: "box"`.

## Agent

- Models: `deepseek-flash` first. After 2 failed check rounds, `deepseek-v4-pro`.
- Send `reasoning_content` back on every assistant message, always. Keep the message prefix stable for the cache.
- Tools: `bash {title, command, timeout_s}` (`title` is a short sentence for the user), `read {path, start, end}`, `edit {path, old, new}` (`old` must match one time; empty `old` creates a file), `ask {question, options[2..4], recommended, why}`, `done {title, summary}`. All tools run through `podman exec`, also `read` and `edit`.
- One tool result has 12 KB maximum (head and tail).
- A turn with no tool call is not success: remind 2 times, then open a card. The same call 3 times: remind. 5 times: open a card.
- Limits for one job: 300 turns, 1.00 USD, 3 hours of work. The model thinks for a long time, and Factory never cuts an answer while data arrives (300 s idle limit, 60 minutes for one answer).
- Thinking: `reasoning_effort` and `max_tokens` are set for each kind of call. An answer that ends with `length`, repeats itself, is empty or contains tool calls as text is not stored. Factory asks again. At a limit, open a `budget` card.
- Retry 429, 500, 503, 504 with backoff (5 retries). 401 opens a `key` card. 402 opens a card that says the balance is empty.
- Comments from users who are not repository members or collaborators are marked as untrusted in the prompt.

## HTTP API

Each request must have `Host: 127.0.0.1:<port>`. `GET /?k=<token>` sets an `HttpOnly; SameSite=Strict` cookie and redirects to `/`. All other routes need the cookie. Each `POST` needs `X-Factory: 1` and a JSON body. CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:`.

| Route | Answer |
|---|---|
| `GET /api/state` | `{seq, ready: {model, gh, podman, box}, jobs: [Job], inbox: [Card]}` |
| `GET /api/jobs/<id>` | `{job: Job, events: [Event]}` |
| `GET /api/jobs/<id>/diff` | the current patch, `text/plain` |
| `POST /api/drop` `{url}` | `{job}`, or 400 `{error}` with a sentence for the user |
| `POST /api/answer` `{card, choice, text}` | `{ok: true}` |
| `POST /api/stop` `{job}` | `{ok: true}` |
| `GET /api/events` | SSE. Each frame is `event: e` and `data: Event` |

The client loads `/api/state`, then opens the SSE stream. When the stream breaks, it connects and loads the state again.

### Job

```json
{"id":"j12","kind":"issue","repo":"owner/name","number":42,"title":"...","url":"https://github.com/...",
 "status":"queued","stage":"read","now":"Runs the tests","turns":0,"cost_usd":0.0,"model":"deepseek-flash",
 "files":0,"added":0,"removed":0,"created_at":1798000000000,"started_at":null,"ended_at":null,"pr_url":null,"error":null}
```

`kind`: `issue`, `pr`. `status`: `queued`, `working`, `watching` (the PR is open and CI runs; `pr_url` is set), `waiting` (a card is open), `done`, `failed`, `stopped`. `now` is one short sentence for the user. Times are Unix ms.

### Card

```json
{"id":"c7","job":"j12","kind":"question","title":"Which date format?","body":"...","evidence":"...",
 "options":[{"id":"a","label":"ISO 8601","recommended":true}],"input":null,"created_at":1798000000000}
```

`kind`: `question`, `key`, `diff`, `access`, `budget`, `trouble`. `job` can be null. `input` is null or `{"label","placeholder","secret"}`. `choice` is an option id, or `"text"` when the user writes an answer. Every card of kind `question` also accepts `"text"`.

### Event

Each event has `seq`, `job` (or null), `at`, `type`. Types:

| Type | Fields | Saved |
|---|---|---|
| `job` | `value: Job` (replace the old one) | no |
| `stage` | `stage`, `status` (`start`, `pass`, `fail`), `note` | yes |
| `delta` | `channel` (`think`, `say`), `text` | no |
| `say` | `text` (the complete text) | yes |
| `tool` | `call`, `name`, `title` (short sentence), `arg` (command or path) | yes |
| `tool_out` | `call`, `text` (a part of the output) | no |
| `tool_end` | `call`, `ok`, `ms`, `tail` (last 2 KB) | yes |
| `edit` | `call`, `path`, `added`, `removed`, `patch` | yes |
| `check` | `where` (`box`, `ci`), `name`, `command`, `status` (`run`, `pass`, `fail`, `known`), `ms`, `tail` | yes |
| `note` | `text` | yes |
| `card` | `value: Card` | yes |
| `ready` | `value: {model, gh, podman, box}` (replace the old one) | no |
| `answered` | `card`, `choice`, `text` (empty for secret input) | yes |

## Wasm module: `web/blood.wasm`

Built from `wasm/` in Blood. No imports. Exports `memory` and:

- `sfx_render(kind: u32, variant: u32) -> u32`: writes interleaved stereo f32 at 48 kHz to `sfx_ptr()`. Returns the frame count.
- `sfx_ptr() -> u32`
- Kinds: 0 `tick` (hover, small move), 1 `drop` (link accepted), 2 `pop` (tool starts), 3 `stamp` (stage passes), 4 `call` (card opens: must get attention, but stay soft), 5 `done` (PR opens), 6 `fail`, 7 `press` (button). `variant` 0..7 changes the pitch a little.
- `fluid_init(w: u32, h: u32, seed: u32)`: `w` x `h` cells, 320 x 200 maximum.
- `fluid_step(dt_ms: f32, px: f32, py: f32, pull: f32, level: f32)`: moves the blood. `px`, `py` are the pointer in 0..1. `pull` 0..1 is how much the blood reaches for the pointer. `level` 0..1 is how full it is.
- `fluid_splash(x: f32, y: f32, force: f32)`
- `fluid_ptr() -> u32`: `w * h` bytes, brightness 0..255. The UI draws it as red halftone dots.

## UI

Look: blood-lang.org. Background `#0a0a0a`, red `#dc1f3a`, bright red `#e8324c`, text `#f2f2f2`, grey `#8a8a8a`, faint `#686868`, lines `#1d1d1d`. Mono text 15px with line height 1.65. Red stamps with rough edges (SVG turbulence and displacement) and dark bold uppercase text. Red underline on the active item. Hatched bars. Halftone images. Motion 120 to 240 ms, `cubic-bezier(.22,1,.36,1)`. Radius 0 to 2px. No cards with shadows, no gradients, no icons from a library. Fonts must have an open licence and be local files.

One page, three states:

1. **Home.** The blood drop (wasm fluid, halftone) is the drop target. Drag a link onto the window, or paste a link anywhere. There is no form. Below it: the jobs, one line each.
2. **Job.** The live view. Left: title, the stages, turns, cost, time. Right: the stream of work as it happens. Read-only. The only control is `stop`. The raw output opens on demand.
3. **Inbox.** Cards. When a card is open, the inbox is the loudest thing on the screen, in every state.

The UI has no settings page. A missing DeepSeek key is an inbox card.
