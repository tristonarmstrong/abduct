<div align="center">

<img src="docs/images/logo.png" width="128" alt="Abduct">

# Abduct

**Drop an issue. Get back a pull request.**

<p>
  <img alt="platform: Linux and macOS" src="https://img.shields.io/badge/platform-Linux_%7C_macOS-333?style=flat-square">
  <img alt="language: Blood 0.0.25" src="https://img.shields.io/badge/language-Blood_0.0.25-dc1f3a?style=flat-square">
  <img alt="model: DeepSeek Flash" src="https://img.shields.io/badge/model-DeepSeek_Flash-4d6bfe?style=flat-square">
  <img alt="sandbox: Podman rootless" src="https://img.shields.io/badge/sandbox-Podman_rootless-892ca0?style=flat-square">
  <img alt="status: early" src="https://img.shields.io/badge/status-early-orange?style=flat-square">
</p>

[Features](#features) · [Quick start](#quick-start) · [Architecture](#architecture) · [Settings](#settings) · [FAQ](#faq)

</div>

## Introduction

Abduct is a software factory that runs on your own computer. Give it a link to a GitHub issue or pull request. An AI agent does the work in a sealed container, and Abduct opens a **draft** pull request. You write no code. Abduct asks you only when it needs a decision.

![Home screen with demo data: each job is a creature in a glass pod](docs/images/home.webp)

## Features

- 🛸 **One action.** Drop a link or paste it. There is no form.
- 🧪 **The lab.** Each job is a creature that grows in a glass pod. One look shows the stage. A click shows each command and change.
- 📥 **Inbox.** When Abduct needs you, it shows one card with one question. Most cards have a recommended answer.
- 🔒 **Sealed work.** The agent has no network, no secrets and no access to your folders.
- ✅ **Code decides.** Tests, lint and diff rules decide if the work passes. The model does not.
- 🔍 **Review with proof.** A second agent tries to break the change. Each problem needs a command that shows it.
- 📸 **Screenshots.** If the change is visible in a browser, the PR has a table with pictures from before and after it.
- 🔁 **CI repair.** Abduct follows the CI of the PR and repairs failed checks, 2 times at most.
- 💬 **Comments.** Abduct follows its PR until you merge or close it. If a comment from a member asks for a fix, it does the work and pushes again.
- 💾 **Safe restart.** Jobs continue after a restart or a crash.
- 🚫 **You keep control.** Abduct never merges and never force-pushes.

<table>
<tr>
<td width="50%"><img src="docs/images/job.webp" width="100%" alt="The lab: a job in the check stage, in the second round"><br><b>Follow a job</b><br>The goo goes from stage to stage. If a check fails, it goes back to work.</td>
<td width="50%"><img src="docs/images/card.webp" width="100%" alt="An inbox card with one question and three answers"><br><b>Answer one question</b><br>Abduct asks only when it needs a decision.</td>
</tr>
<tr>
<td width="50%"><img src="docs/images/log.webp" width="100%" alt="The steps of the work stage with the commands"><br><b>See the details</b><br>Click a stage to see its commands, changes and output.</td>
<td width="50%"><img src="docs/images/done.webp" width="100%" alt="A job that is done, with the pull request in the beam of the UFO"><br><b>Read the pull request</b><br>The UFO holds the pull request. The card shows if it is open, merged or closed.</td>
</tr>
</table>

All pictures show demo data.

## Quick start

### Requirements

| Tool | Why |
|---|---|
| Linux or macOS | Tested only on Fedora (arm64) and on a Mac with Apple silicon |
| [Blood](https://github.com/anomalyco/blood) 0.0.25 and Clang 16 or later | Builds Abduct |
| `podman` (rootless) | Runs the containers. On macOS it needs a Podman machine. |
| `gh` (signed in), `git`, `curl` | GitHub and the model. Screenshots need `gh` 2.104 or later. |
| A [DeepSeek API key](https://platform.deepseek.com) | The model. DeepSeek charges you for its use. |

### Install and start

```sh
gh repo clone tristonarmstrong/abduct
cd abduct
blood build abduct.main -o out/abduct
out/abduct
```

To add Abduct to the menu of your desktop, run `desktop/install.sh`. To remove it, run `desktop/install.sh --uninstall`.

On macOS, the same script puts `Abduct.app` in `~/Applications`. The app has its own copy of the files, so run the script again after each build. The log is `~/Library/Logs/Abduct.log`. A job can use 4 GB of memory, so give the Podman machine 6 GB or more.

### First job

1. Paste your DeepSeek key into the first card.
2. Drop a link to a GitHub issue on the window. You need push access to the repository.
3. Wait. The first job builds the work box, which takes some minutes.
4. Read the pull request.

To stop Abduct, press `Ctrl+C`. If you started it from the menu, run `pkill -INT -x abduct`. When you close the window, Abduct continues to run.

> [!IMPORTANT]
> Abduct sends parts of the repository to the DeepSeek API. Do not use it on code that must not leave your computer.

## Architecture

### Overview

Abduct is one program. It serves its own UI, keeps the state of all jobs, and starts normal command-line tools for the other work.

```mermaid
flowchart TB
    user(["You"])
    subgraph pc["Your computer"]
        ui["Browser window<br/>web2/ and Blood wasm"]
        subgraph app["out/abduct (one Blood program)"]
            sup["Supervisor"]
            web["Web server<br/>127.0.0.1:4666"]
            desk["Desk<br/>jobs, inbox, events"]
            worker["Worker<br/>one job at a time"]
            watch["Watch<br/>CI of open PRs"]
        end
        files[("Data folder<br/>job.json, events.jsonl")]
        subgraph pod["Podman, rootless"]
            box["Work box<br/>no network, no secrets"]
        end
    end
    gh["GitHub"]
    ds["DeepSeek API"]
    user -->|"drops a link"| ui
    ui -->|"HTTP POST"| web
    web -->|"SSE"| ui
    sup -->|"restarts after a crash"| web
    web <--> desk
    desk <--> worker
    desk <--> watch
    desk --> files
    worker -->|"podman exec"| box
    box -->|"patch only"| worker
    worker -->|"curl"| ds
    worker -->|"git, gh"| gh
    watch -->|"gh"| gh
```

### The stages of a job

Code controls the stages (blue). The model works only inside `work` and `review` (green), and in the screenshot step of `ship`.

```mermaid
flowchart TB
    read["read<br/>the issue or PR"] --> setup["setup<br/>clone, dependencies"]
    setup --> work["work<br/>the agent"]
    work --> check["check<br/>tests in a clean box"]
    check -->|"pass"| review["review<br/>tries to break it"]
    check -->|"fail, 3 rounds at most"| work
    review -->|"no problem"| ship["ship<br/>screenshots, draft PR"]
    review -->|"proven problem, 1 time"| work
    ship --> watch["watch<br/>CI on GitHub"]
    watch -->|"CI fails, 2 times at most"| work
    watch -->|"CI passes"| done(["done"])
    done -->|"comment asks for a fix"| work
    classDef agent fill:#2f7d55,stroke:#7fe0a8,color:#ffffff
    classDef code fill:#24324a,stroke:#6fb6ff,color:#ffffff
    class work,review agent
    class read,setup,check,ship,watch code
```

| Stage | What it does |
|---|---|
| `read` | Reads the issue or PR and its comments. Checks that it is open and that you can push. |
| `setup` | Clones the repository, installs the dependencies and runs the checks one time as a baseline. |
| `work` | The agent finds the cause, changes the code and tests it. |
| `check` | Runs the checks in a new container. A test that failed before the change does not count. |
| `review` | An agent with a new context tests the change. The limits are 40 steps, 10 minutes and 0.15 USD. |
| `ship` | Takes screenshots if the change is visible. The limits are 25 steps, 8 minutes and 0.10 USD. Pushes a branch and opens a draft PR. For a PR link, it pushes to the branch of that PR. |
| `watch` | Moves the PR out of draft mode so that CI runs, then follows the CI. Other jobs can work at the same time. |

### Containers and trust

Abduct does not trust the agent, the repository or the text of an issue. Work leaves a container only as a patch. Abduct checks the patch and applies it to its own clean clone. The DeepSeek key and the GitHub login stay on the host.

```mermaid
flowchart TB
    subgraph host["Host (trusted)"]
        clone["Clean clone"]
        verify["Patch parser<br/>and diff rules"]
    end
    subgraph boxes["Containers (not trusted)"]
        s["setup<br/>network on, no agent"]
        img[("Image of this job")]
        w["work<br/>network off, agent"]
        c["check<br/>network off"]
        r["review<br/>network off"]
    end
    net(("Internet"))
    net -->|"dependencies"| s
    clone -->|"copy of the code"| s
    s -->|"podman commit"| img
    img --> w
    img --> c
    img --> r
    w -->|"patch"| verify
    verify -->|"apply"| c
    verify -->|"apply"| r
    verify -->|"apply and commit"| clone
    clone -->|"git push"| net
```

### One job, step by step

```mermaid
sequenceDiagram
    actor U as You
    participant W as Window
    participant F as Abduct
    participant M as DeepSeek
    participant B as Box
    participant G as GitHub
    U->>W: Drop a link
    W->>F: POST /api/drop
    F->>G: Read the issue (gh)
    F->>B: Set up the box and run the checks one time
    loop Until the agent calls done
        F->>M: Messages and tools
        M-->>F: Thinking and tool calls (stream)
        F-->>W: Live events (SSE)
        F->>B: Run the tool (no network)
        B-->>F: Output
    end
    opt The agent needs a decision
        F-->>W: Inbox card
        U->>W: Choose an answer
        W->>F: POST /api/answer
    end
    F->>B: Check and review in clean boxes
    F->>G: Push the branch and open a draft PR
    F->>G: Mark the PR ready for review
    loop Until the CI ends
        F->>G: Read the checks
    end
    F-->>W: Done
```

### The states of a job

```mermaid
stateDiagram-v2
    [*] --> queued: link accepted
    queued --> working: worker is free
    working --> waiting: card
    waiting --> working: answer
    working --> watching: PR is open
    watching --> working: CI fails
    watching --> done: CI ends
    done --> queued: new comment on the PR
    working --> failed: error or limit
    working --> stopped: you or the agent stop the job
    watching --> stopped: you press Stop
    waiting --> stopped: you press Stop
    done --> [*]
    failed --> [*]
    stopped --> [*]
```

[`docs/design.md`](docs/design.md) has the complete contract: the API, the events and all limits.

## Technology

| Part | Technology |
|---|---|
| Backend | Blood |
| UI | HTML, CSS and JavaScript with no framework, WebGL |
| Goo, dust and sounds | Blood, compiled to WebAssembly |
| Live updates | Server-sent events |
| Containers | Podman, rootless |
| Model | `deepseek-flash`. After 2 failed rounds, `deepseek-v4-pro`. |

## Project structure

```text
abduct/
├── src/            backend
│   ├── desk.blood          state of all jobs, inbox, events
│   ├── worker.blood        the queue
│   ├── stage_*.blood       the stages of a job
│   ├── watch.blood         CI of open PRs
│   ├── follow.blood        merges and comments after the CI
│   ├── model.blood         DeepSeek calls
│   ├── prompt.blood        instructions for the agent
│   ├── box.blood           containers
│   ├── web.blood           web server
│   └── supervisor.blood    restart after a crash
├── web2/           UI (default)
├── web/            first UI
├── wasm2/, wasm/   WebAssembly modules of the two UIs
├── box/            Containerfile and bundled screenshot tool of the work box
├── desktop/        menu entry and icon
├── tests/          end-to-end tests
├── bench/          benchmark with real issues
└── docs/           design contracts and measurements
```

## Settings

Abduct needs no settings. These variables are for tests and special cases.

| Variable | Default | Meaning |
|---|---|---|
| `DEEPSEEK_API_KEY` | | Overrides the saved key |
| `ABDUCT_PORT` | `4666` | Port of the UI |
| `ABDUCT_HOME` | `~/.local/share/abduct` | Folder for the data |
| `ABDUCT_CONFIG` | `~/.config/abduct` | Folder for the key |
| `ABDUCT_WEB` | `web2/` | Folder of the UI |
| `ABDUCT_EFFORT` | `max` | How much the model thinks |
| `ABDUCT_MAX_TOKENS` | `256000` | Largest answer in tokens |
| `ABDUCT_REVIEW` | `tools` | `tools`, `blind` (the reviewer sees only the diff) or `off` |
| `ABDUCT_REVIEW_MS` | `600000` | Time limit of the review |
| `ABDUCT_SHOTS` | | `off` takes no screenshots |
| `ABDUCT_SHOTS_MS` | `480000` | Time limit of the agent that takes the screenshots |
| `ABDUCT_POLL_MS` | `30000` | Time between two looks at the CI |
| `CONTAINER_CONNECTION` | macOS: `podman-machine-default` | The Podman connection. It must be rootless. |
| `ABDUCT_NO_OPEN` | | `1` does not open the window. The file `url` in the data folder has the link. |
| `ABDUCT_MODEL_URL`, `ABDUCT_GH` | | Replacements for DeepSeek and `gh` |

## Development

```sh
blood test                          # unit tests
tests/e2e.sh                        # end-to-end tests, 4 at a time
tests/e2e.sh ask stop               # some tests only
blood test -k random --seeds 0:5000 # more random input for the parsers
bun web2/dev/mock.js                # the UI with demo data, on port 4778
```

The end-to-end tests use a fake GitHub and a mock model, so they cost nothing. The test `node` downloads Node, and the test `shots_vite` downloads npm packages. [`bench/`](bench/README.md) measures Abduct with the real model, which costs money.

## FAQ

<details>
<summary><b>How good is it?</b></summary>

In our small benchmark with real issues, Abduct solved 7 of 10 hard issues. A hard job took 7 to 13 minutes and cost 0.09 to 0.21 USD. We also used these issues to improve the prompts, so new issues can give a lower result. [`docs/model.md`](docs/model.md) has the details. Always read the PR before you merge it.

</details>

<details>
<summary><b>Do I need Chrome?</b></summary>

No. With Chrome, Chromium, Brave, Edge or Vivaldi, Abduct opens in its own window. With other browsers, it opens as a normal tab.

</details>

<details>
<summary><b>What does one job cost at most?</b></summary>

At 1.00 USD, Abduct stops and asks you. An answer that is in progress can go a little over this limit.

</details>

<details>
<summary><b>Abduct crashed. Where is the reason?</b></summary>

Read `crash.log` in the data folder. Abduct starts again automatically, 5 times in 10 minutes at most. A job that was active in 3 crashes fails.

</details>

<details>
<summary><b>Does it work on Windows?</b></summary>

Not now.

</details>

## Contributing

Open an issue before a large change. Before you open a PR, run `blood check`, `blood test` and `tests/e2e.sh`. If you change the behavior, update `docs/design.md` first.

## License

This project has no license yet. Until it has one, all rights stay with the author.
