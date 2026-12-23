# Factory

Factory is a local software factory. Drop a link to a GitHub issue or PR. Factory does the work and opens a draft PR. It asks you only when it needs a decision.

## Start

You need Linux, `podman` (rootless), `gh` (signed in), `git`, `curl` and Blood 0.0.19.

```sh
blood build factory.main -o out/factory
out/factory
```

The page opens in its own window if Chrome, Chromium, Brave, Edge or Vivaldi is installed (Flatpaks too). If not, it opens as a tab in your default browser. It does not have to be your main browser. The first start asks for a DeepSeek key. The first job builds the work box, which takes some minutes. Factory builds it again when `box/Containerfile` changes.

To add Factory to the menu of your desktop, run `desktop/install.sh`. To remove it, run `desktop/install.sh --uninstall`. If Factory runs already, the menu entry only opens the window.

To stop Factory, press Ctrl+C. A job that works continues at the next start.

If the app crashes, Factory starts it again, 5 times in 10 minutes at most. The jobs continue and an open window stays connected. `crash.log` in the data folder has the reason. A job that was active in 3 crashes fails.

## How it works

1. `read`: Factory reads the issue with `gh`.
2. `setup`: It clones the repository and installs the dependencies in a container. This is the only step with a network. If the repository needs a different Node than version 22, this step gets it from nodejs.org. If an install fails, it tries one fallback. If that fails too, it asks you.
3. `work`: The model works in a container with no network, no secrets and no host folders.
4. `check`: Factory runs the checks on a clean copy in a new container. If a check failed before the change too, only new failed tests count (pytest, vitest, jest, go test, cargo test, phpunit and Pest).
5. `review`: A model with a new context tests the change in its own container. It must give a command for each problem. Factory runs these commands in a clean container and gives the outputs to the agent, one time. The review ends after 40 steps, 10 minutes or 0.15 USD.
6. `ship`: Factory pushes a branch and opens a draft PR. It never merges.
7. `watch`: Factory follows the CI of the PR. If the CI fails, the model gets the log and repairs the change, 2 times at most. If GitHub does not answer for 60 minutes, the watch ends. Other jobs can work at the same time.

`docs/design.md` has the complete contract.

## Files

- `~/.config/factory/key`: the DeepSeek key. `DEEPSEEK_API_KEY` overrides it.
- `~/.local/share/factory/`: the session token and the jobs.

## Settings

| Variable | Meaning |
|---|---|
| `FACTORY_HOME`, `FACTORY_CONFIG` | Other folders for the data and the key |
| `FACTORY_PORT` | Other port than 4666 |
| `FACTORY_WEB` | Other folder for the UI than `web2/` |
| `FACTORY_MODEL_URL`, `FACTORY_GH` | Replacements for DeepSeek and `gh`, for tests |
| `FACTORY_EFFORT`, `FACTORY_MAX_TOKENS` | How much the model thinks during the work (`max`), and the largest answer in tokens (256000) |
| `FACTORY_REVIEW` | `tools` (normal), `blind` (the reviewer sees only the diff) or `off` |
| `FACTORY_REVIEW_MS` | Time limit of the review (600000) |
| `FACTORY_POLL_MS` | Time between two looks at the CI (30000). The other times of the watch change with it. |
| `FACTORY_NO_OPEN=1` | Do not open the window. `url` in the data folder has the link. |

## Tests

```sh
blood test            # unit tests
tests/e2e.sh          # end-to-end tests with podman, a fake gh and a mock model, 4 at a time
tests/e2e.sh ask stop # some tests only
blood test -k random --seeds 0:5000 # more random input for the parsers
```

The end-to-end tests do not contact GitHub or DeepSeek. The test `node` downloads Node. `E2E_JOBS=2` runs only 2 at a time.

## Code

- `src/desk.blood`: the state of all jobs, the inbox and the events
- `src/worker.blood`, `src/stage_*.blood`: the stages of a job
- `src/supervisor.blood`: starts the app again after a crash
- `src/watch.blood`, `src/checks.blood`, `src/redact.blood`: the CI of an open PR, and its logs
- `src/model.blood`, `src/stream.blood`, `src/guard.blood`, `src/history.blood`: DeepSeek
- `src/prompt.blood`, `src/tools.blood`: what the agent reads and can do
- `src/box.blood`, `src/proc.blood`, `src/git.blood`, `src/github.blood`: containers and programs
- `src/rules.blood`, `src/patch.blood`, `src/detect.blood`, `src/node.blood`, `src/failures.blood`: diff rules, patch checks, detection of checks, the Node version and failed tests
- `src/web.blood`: the web server
- `box/Containerfile`: the work box
- `desktop/`: the menu entry and its icon
