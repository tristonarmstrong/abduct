# Benchmark with real issues

This measures how well Factory solves real, recent GitHub issues with the real model. It costs money. GitHub stays fake, and pushes go to local repositories.

```sh
python3 bench/prep.py expr echo          # prepares tasks (all tasks with no name)
python3 bench/run.py my-variant -j 4 --env FACTORY_EFFORT=max expr echo
python3 bench/fairjudge.py --all         # judges all saved patches again, with no model
```

- The key comes from `~/.config/factory-test/key`. Runs stop when the balance is below `MIN_BALANCE` (1 USD).
- The data goes to `~/.cache/factory-bench` (`FACTORY_BENCH` changes this).
- `prep.py` has the list of tasks. Each task is the code before a merged fix, with the issue text from before the fix.
- `hidden` tests are the tests of the maintainers. They sometimes need names that the issue does not give, so a good patch can fail.
- `fair/` has our own tests for the hard tasks. They check only what the issue asks for. Use the `fair` numbers for comparisons.

`docs/model.md` has the results so far.
