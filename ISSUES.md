# Issues

Problems that the user finds in Abduct. New entries go at the top of "Open". When an entry is fixed, move it to "Fixed" and add the PR.

Status: `open`, `in work` or `fixed`.

## Open

### 1. The watch ends too early, and the result looks merged

Status: `in work`, branch `watch-until-merged`. Found: 2026-12-24.

**What happens**

1. The watch ends with success.
2. The UFO holds the card of the pull request, and the card looks merged. The pull request is still open.
3. After that, Abduct never looks at the pull request again. It does not see a merge, a close or a comment.

**Why**

- `drawCard` in `web2/stage.js` paints the icon of each pull request in purple (`#7a4fc0`). On GitHub, purple means merged. The card has no text about the state.
- `look` in `src/watch.blood` ends the job as `done` when the CI passes, when there is no CI, and in some other cases. `finish` then removes the containers, the image and the clone.
- `look` reads the state, the commits and the checks of the pull request. It does not read comments.

**What it must do**

- [x] The card shows the real state: open, merged or closed. Only a merged pull request is purple.
- [x] After the CI ends, Abduct continues to look at the pull request from time to time, until a person merges or closes it.
- [x] When a person merges or closes it, the job and the card change to that state.
- [x] When a new comment or review arrives, Abduct reads it and decides if it asks for a fix.
- [x] If it asks for a fix, the job goes back to `work` with the comment, then through `check`, `review` and `ship` again, with a normal push to the same branch.
- [x] If it does not ask for a fix, the job does not change.
- [x] This continues to work after a restart of Abduct.

**Watch out for**

- Abduct posts with the GitHub account of the user. It must know its own comments, or it answers itself in a loop. The name of the author is not sufficient.
- A comment is untrusted text, and each new round costs money. Proposal: only comments of the owner, members and collaborators can start a round. `is_member` in `src/github.blood` knows them.
- There must be a limit for the rounds that comments start. At the limit, a card opens.
- The work box is gone after the CI ends. Keep it, or make it again with `setup` when a comment arrives. To make it again uses less disk space.
- Many jobs can wait for a merge at the same time. Look less often after the CI ends.
- If a person pushed to the branch, Abduct must not write over that work.
- `docs/design.md` ("Watch") and `docs/design-v2.md` describe the present behavior. Change them first.

## Fixed

None.
