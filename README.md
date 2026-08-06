# Expencia

Plan next month before the money arrives.

A budget planner for two people with irregular freelance income. You write down
what next month needs to pay for, mark the unavoidable things **mandatory**, and
when a project payment lands the app works out which of those goals the money
can actually *finish* — smallest first, so you end up with completed things
rather than five half-funded ones.

Mobile-first PWA. Hosted free on GitHub Pages, synced through Firebase, installs
to a phone home screen, works offline.

---

## Run it now

```bash
npm install
```

```bash
npm run dev
```

No account, no config. Data is saved in your browser on that one device, and
everything works: goals, income, allocation, month close, insights. Set up
syncing whenever you're ready.

```bash
npm test
```

83 tests, nearly all on the money logic. Run them before you trust a change.

---

## Setup for two people

**In a hurry?** Hand [`docs/SETUP-PROMPT.md`](docs/SETUP-PROMPT.md) to Cowork —
it's the whole thing written as a brief for an agent.

Roughly ten minutes. Almost all of it is the Firebase console.

### 1. Firebase

At <https://console.firebase.google.com>:

1. **Add project** → name it `expencia`. Analytics can be off.
2. **Build → Firestore Database → Create database** → *Production mode* →
   region `asia-south1` (or whichever is nearest).
3. **Build → Authentication → Get started → Google** → enable → save.
4. **Firestore → Rules** → paste the contents of
   [`firestore.rules`](firestore.rules) → **Publish**.
5. **Project settings (⚙) → Your apps → Web (`</>`)** → register → copy the
   `firebaseConfig` values.

You do **not** create any collections or documents by hand. The app provisions
itself — that's what those rules are for.

### 2. Local `.env`

```bash
cp .env.example .env
```

Paste the config values in and restart `npm run dev`. You'll get a Google
sign-in screen instead of the device-only banner.

### 3. GitHub Pages

1. Create a **public** repo named `expencia` and push to `main`. Public because
   Pages won't publish from a private repo on the Free plan — and there's
   nothing sensitive in the code (see below).
2. **Settings → Pages → Source: GitHub Actions.**
3. **Settings → Secrets and variables → Actions**, one secret per line of your
   `.env`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
   `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`,
   `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`,
   `VITE_HOUSEHOLD_ID`.
4. **Firebase → Authentication → Settings → Authorized domains** → add
   `<your-username>.github.io`, or sign-in works locally and fails on the live
   site.

Push to `main` and it deploys to `https://<your-username>.github.io/expencia/`.

> If the repo isn't named `expencia`, set `BASE_PATH=/your-repo-name/` in the
> build step, or the assets 404.

### 4. Both of you

1. You sign in first. The app creates the household with you in it.
2. Your partner signs in on their phone. They get an **Almost there** screen
   with a code — they tap to copy and send it over.
3. You: **Settings → Members → Add**, paste, save.
4. They reload. Done — edits show up on the other phone in about a second.

Then Chrome menu → **Add to Home screen** on both phones.

### About the Firebase keys

They're public identifiers, not credentials — every deployed Firebase app ships
them. What protects the data is [`firestore.rules`](firestore.rules): only UIDs
in the household's `members` array can read or write anything, the member list
can only be changed by an existing member, and nobody can remove themselves to
lock the other person out. Keeping the keys in Actions secrets is tidiness, not
security.

---

## How the allocation works

Money is handed out in strict tier order — **mandatory**, then **important**,
then **optional**. Within a tier, the default strategy is **complete-first**:
smallest remaining gap first, so the money finishes whole goals.

৳1,500 arrives. September has a ৳1,200 internet bill and ৳500 of groceries:

| Goal | Tier | Gets | Result |
|---|---|---|---|
| Groceries | mandatory | ৳500 | ✅ done |
| Internet bill | mandatory | ৳1,000 | 🟡 ৳200 short |
| Date night (৳3,000) | optional | — | ⛔ not this month |

**Anti-scatter** (on by default) is why the ৳3,000 date night gets nothing rather
than a useless slice: a non-mandatory goal the money can't finish is skipped, and
the money moves to something it can complete. Mandatory goals are exempt —
partial rent still beats no rent.

Nothing is written until you confirm the preview sheet. Every line is editable,
and the strategy can be swapped to re-run.

### The one rule

The `allocations` ledger is the only place money is recorded. Goal funding,
income usage and the pool balance are all *derived* from it:

```
goal.allocated   = Σ allocations for that goal
income.allocated = Σ allocations from that income
pool             = Σ incomes − Σ allocations
```

Nothing stores those numbers, so nothing can drift out of agreement. Delete an
income and every goal it funded unwinds automatically.

---

## Layout

```
src/
  engine/      pure money logic — no React, no network, heavily tested
    allocate.ts      the allocation engine
    feasibility.ts   "can I afford this?" status chips
    rollover.ts      month close and carry-forward
    ledger.ts        reclaiming money from allocation lines
  lib/
    repo/            storage adapters behind one interface
      cache.ts         localStorage, updatedAt stamps, tombstones
      firestore.ts     the default: realtime sync
      local.ts         device-only
      github.ts        alternative: a private repo as the database
    sync/            merge + repair, for the GitHub backend
  store/
    ops.ts           every money operation, as pure functions → writes
    hydrate.ts       derives allocated / pool from the ledger
  features/    one folder per screen
```

`engine/`, `store/ops.ts` and `lib/sync/merge.ts` import nothing but types.
That's what keeps the money rules testable without a network and identical
across every backend.

Full design notes: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Not using Firebase

There's a second backend that uses a **private GitHub repo** as the database —
no third party at all, at the cost of a personal access token on each phone and
sync that polls rather than pushes. It only activates when Firebase isn't
configured. See §8.5 of the architecture doc, then **Settings → Connect GitHub**.
