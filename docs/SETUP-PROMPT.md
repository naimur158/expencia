# Setup brief — hand this to Cowork

Copy everything below the line into a new Cowork session. It's written to stand
on its own; the agent won't have seen this project before.

**One thing to know first:** a few clicks legally can't be delegated — accepting
Google's Firebase terms, and creating a project on your Google account. The
agent will stop and tell you when it hits one. Budget about three minutes of
your own clicking; everything else it can do or walk you through.

---

## Task: deploy Expencia and connect it to Firebase

I have a finished web app at `C:\1.Naimur Rahman\2.Work (CLAUDE)\expencia`.
It's a Vite + React + TypeScript PWA — a budget planner my girlfriend and I will
use on our phones. It's built and tested; nothing about the code needs changing.

I need it **deployed to GitHub Pages and syncing through Firebase**. Please do
as much as you can yourself and give me a short numbered list of anything only I
can click. Read `README.md` and `docs/ARCHITECTURE.md` in the repo first.

### Part 1 — Firebase (I'll need to do the account bits)

Tell me exactly what to click for anything requiring my consent. For everything
else, proceed.

1. At <https://console.firebase.google.com>, create a project called
   **expencia**. Google Analytics can be off.
2. **Build → Firestore Database → Create database → Production mode.** Region:
   pick one near Bangladesh — `asia-south1` is the usual choice.
3. **Build → Authentication → Get started → Google → Enable → Save.**
4. **Authentication → Settings → Authorized domains → Add domain**, and add
   `<my-github-username>.github.io`. Without this, sign-in fails on the live
   site but works locally, which is a confusing way to find out.
5. **Firestore → Rules**: replace everything with the contents of
   `firestore.rules` from the repo, then **Publish**. Don't retype it — copy the
   file exactly. These rules let the app set itself up, so please don't
   substitute the Firebase starter rules.
6. **Project settings (gear icon) → Your apps → Web (`</>`)** → register an app
   → copy the `firebaseConfig` values.

**Do not** create any collections or documents by hand. The app provisions the
household itself on first sign-in — that's what the rules in step 5 are for.

### Part 2 — GitHub

7. Create a **public** repository named `expencia` and push the local project to
   `main`. (Public because GitHub Pages won't publish from a private repo on the
   Free plan. No credentials live in the code — see §9 of the architecture doc.)
8. **Settings → Pages → Source: GitHub Actions.**
9. **Settings → Secrets and variables → Actions → New repository secret**, one
   per value from step 6:

   | Secret name | Value from firebaseConfig |
   |---|---|
   | `VITE_FIREBASE_API_KEY` | `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `VITE_FIREBASE_PROJECT_ID` | `projectId` |
   | `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
   | `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
   | `VITE_FIREBASE_APP_ID` | `appId` |

   There is no household id to set — the app is multi-tenant and each account
   gets its own household on first sign-in.

10. Also write the same values into a local `.env` (copy `.env.example`), so
    `npm run dev` uses Firebase too. `.env` is gitignored — don't commit it.

### Part 3 — Check it actually works

11. Push to `main` and watch the Actions run. It runs `npm test` before
    building; if tests fail, stop and show me the output rather than working
    around it.
12. Open `https://<my-username>.github.io/expencia/`, sign in with Google, and
    choose **Start a household**. I should land on an empty Home screen, not an
    error.
13. Confirm in **Firestore → Data** that a `households/<random-id>` document now
    exists with my UID in a `members` array. The app creates it. If it didn't,
    the rules from step 5 didn't publish correctly — check that before creating
    anything by hand.
14. Add a goal and an income in the app, and confirm documents appear under that
    household's `goals` and `incomes` subcollections.

### Part 4 — Add my girlfriend

15. She opens the same URL on her phone, signs in with her own Google account,
    and chooses **Someone is inviting me**. She gets a code — she taps to copy
    and sends it to me.
16. On my phone: **Settings → Members → Add**, paste her code, save.
17. She reloads and should see the same data. Both of us then use Chrome's
    **Add to Home screen** to install it.

### Part 5 — Confirm other people are isolated

18. The app is multi-tenant on purpose: I want to be able to share the link.
    Please verify that with a third Google account — sign in, choose **Start a
    household**, and confirm it sees an empty plan, *not* mine. Then confirm my
    account still can't see theirs.

### Report back

When you're done, tell me:
- the live URL
- anything you couldn't do and need me to click, as a numbered list
- whether steps 12–14 passed, with what you actually saw

### Please don't

- Change application code, tests, or `firestore.rules` to make something pass.
  If a step fails, tell me what failed and why.
- Put the Firebase config directly in a committed file. It isn't secret, but it
  belongs in `.env` and Actions secrets.
- Loosen the Firestore rules to `allow read, write: if true`. That would make
  our finances world-readable to anyone who finds the project id.
