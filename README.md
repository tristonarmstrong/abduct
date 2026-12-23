# Factory

Factory is a local software factory. Drop a link to a GitHub issue or PR. Factory does the work and opens a draft PR. It asks you only when it needs a decision.

## Start

You need Linux, `podman` (rootless), `gh` (signed in), `git`, `curl` and Blood 0.0.19.

```sh
blood build factory.main -o out/factory
out/factory
```

The page opens in its own window. The first start asks for a DeepSeek key. The first job builds the work box, which takes some minutes. Factory builds it again when `box/Containerfile` changes.

To add Factory to the menu of your desktop, run `desktop/install.sh`. To remove it, run `desktop/install.sh --uninstall`. If Factory runs already, the menu entry only opens the window.

To stop Factory, press Ctrl+C. A job that works continues at the next start.

## How it works

1. `read`: Factory reads the issue with `gh`.
2. `setup`: It clones the repository and installs the dependencies in a container. This is the only step with a network. If an install fails, it tries one fallback. If that fails too, it asks you.
3. `work`: The model works in a container with no network, no secrets and no host folders.
4. `check`: Factory runs the checks on a clean copy in a new container.
5. `review`: A model with a new context reads the diff.
6. `ship`: Factory pushes a branch and opens a draft PR. It never merges.
7. `watch`: Factory follows the CI of the PR. If the CI fails, the model gets the log and repairs the change, 2 times at most. Other jobs can work at the same time.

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
| `FACTORY_EFFORT`, `FACTORY_MAX_TOKENS` | How much the model thinks (`max`), and the largest answer in tokens (256000) |
| `FACTORY_POLL_MS` | Time between two looks at the CI (30000). The other times of the watch change with it. |
| `FACTORY_NO_OPEN=1` | Do not open the window. `url` in the data folder has the link. |

## Tests

```sh
blood test            # unit tests
tests/e2e.sh          # end-to-end tests with podman, a fake gh and a mock model, 4 at a time
tests/e2e.sh ask stop # some tests only
```

The end-to-end tests do not contact GitHub or DeepSeek. `E2E_JOBS=2` runs only 2 at a time.

## Code

- `src/desk.blood`: the state of all jobs, the inbox and the events
- `src/worker.blood`, `src/stage_*.blood`: the stages of a job
- `src/watch.blood`, `src/checks.blood`, `src/redact.blood`: the CI of an open PR, and its logs
- `src/model.blood`, `src/stream.blood`, `src/guard.blood`, `src/history.blood`: DeepSeek
- `src/prompt.blood`, `src/tools.blood`: what the agent reads and can do
- `src/box.blood`, `src/proc.blood`, `src/git.blood`, `src/github.blood`: containers and programs
- `src/rules.blood`, `src/patch.blood`, `src/detect.blood`: diff rules, patch checks and detection of checks
- `src/web.blood`: the web server
- `box/Containerfile`: the work box
- `desktop/`: the menu entry and its icon
