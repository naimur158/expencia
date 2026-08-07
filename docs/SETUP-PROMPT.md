# Finish-setup brief — hand this to Cowork

Copy everything below the line into a new Cowork session. It's written to stand
on its own; the agent won't have seen this project before.

**Two things to expect.** A few Firebase console clicks need your Google account
and can't be delegated — the agent will stop and tell you which. And step 2 is
the one that actually matters: if the rules aren't republished, the app breaks
with a permission error no matter what else is right.

---

## Task: finish setting up Expencia

I have a budget-planner PWA at `C:\1.Naimur Rahman\2.Work (CLAUDE)\expencia`,
repo `naimur158/expencia`. It's built, tested and already deployed. I need the
last few steps done. Read `README.md` and `docs/ARCHITECTURE.md` first.

### Already done — please don't redo these

- Firebase project exists; its web config is in local `.env` and in the repo's
  Actions secrets.
- Repo is public, GitHub Pages is served from GitHub Actions, and a deploy has
  already run green.
- Live at **https://naimur158.github.io/expencia/** — currently serving the
  older build.

### 1. Merge the open PR

`https://github.com/naimur158/expencia/pull/1` — "Make households multi-tenant".
Merge it into `main` and confirm the deploy workflow runs green afterwards.

Before merging, sanity-check that the diff does what its description claims. If
something looks wrong, tell me rather than merging.

### 2. Republish the Firestore rules ← the one that matters

Firebase console → **Firestore Database → Rules**. Replace everything with the
contents of `firestore.rules` from the repo (take it from `main` after the merge,
not from an older copy), then **Publish**.

The previous rules have no `list` permission. Without it the app can't run its
membership lookup, so every sign-in dead-ends on a permission error. If sign-in
fails later, check this first.

Copy the file exactly. Do not substitute Firebase's starter rules, and do not
"simplify" it to `allow read, write: if true` — that would make everyone's
finances world-readable to anyone who finds the project id.

### 3. Authorized domain

Firebase console → **Authentication → Settings → Authorized domains**. Confirm
`naimur158.github.io` is listed; add it if not.

This is the classic silent failure: without it sign-in works fine on localhost
and fails only on the live site.

### 4. Check it actually works

Tell me what you actually saw at each step, not just that you did it.

1. Open https://naimur158.github.io/expencia/ and sign in with Google.
2. I should get a **Start a household / Someone is inviting me** choice. If
   instead I get an error or a spinner that never resolves, stop — that almost
   certainly means step 2 didn't take.
3. Choose *Start a household*, name it, and land on an empty Home screen.
4. In Firestore → Data, confirm a `households/<random-id>` document exists with
   my UID in a `members` array. The app creates this; don't create it by hand.
5. Add a goal and an income, and confirm documents appear under that household's
   `goals` and `incomes` subcollections.

### 5. Add my girlfriend

1. She opens the same URL on her phone, signs in with her own Google account,
   and picks **Someone is inviting me**. She gets a code — she taps to copy and
   sends it to me.
2. On my phone: **Settings → Members → Add**, paste her code, save.
3. She reloads and should see the same data.
4. Both of us: Chrome menu → **Add to Home screen**.

### 6. Confirm strangers are isolated

The link is meant to be shareable. With a third Google account, sign in, choose
*Start a household*, and confirm it sees an empty plan — **not** mine. Then
confirm my account still can't see theirs.

If that isolation doesn't hold, stop and tell me immediately.

### 7. Cleanup

- Delete the `VITE_HOUSEHOLD_ID` Actions secret and its line in local `.env`.
  Nothing reads it any more.
- `.github/workflows/deploy.yml` still passes `VITE_HOUSEHOLD_ID` to the build.
  Removing that line needs a token with the `workflow` scope:
  `gh auth refresh -h github.com -s workflow`. Harmless if left — it just sets
  an env var nothing reads.

### Report back

- Confirmation that steps 4, 5 and 6 passed, with what you actually saw.
- A numbered list of anything you couldn't do and need me to click.
- Anything that looked wrong along the way.

### Please don't

- Change application code, tests or `firestore.rules` to make a step pass. If
  something fails, tell me what failed and why.
- Commit `.env` or paste Firebase config into a tracked file. It isn't secret,
  but it belongs in `.env` and Actions secrets.
- Create Firestore documents by hand. The app provisions itself, and a
  hand-made household is a good way to hide a broken rules deploy.
