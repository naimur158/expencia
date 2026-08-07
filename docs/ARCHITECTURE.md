# Expencia — Architecture & Design Plan

> Couple's monthly budget planner + income allocation engine.
> Static PWA on GitHub Pages, data in a private GitHub repo. 2 users.

---

## 1. Core Idea

Traditional expense trackers record the **past**. Expencia plans the **future**.

The mental model:

```
Ekhon: August 2026  →  amra kaaj kortesi, taka aschhe
Plan:  September 2026 →  ei taka diye ki ki korte parbo?
```

Every rupee that comes in gets **assigned a job** before it is spent. When a
freelance project payment lands, the app decides which of next month's goals
that money can actually complete — mandatory goals first, then the ones that
can be finished *fully* rather than half-funding everything.

This is "zero-based envelope budgeting" + a greedy allocation solver, tuned for
irregular freelance income.

---

## 2. Users & Roles

| Role | Who | Can do |
|---|---|---|
| Member | Naimur | Everything — add income, goals, allocate, close month |
| Member | Partner | Everything (equal rights) |

No admin/viewer split. Two people who trust each other → one shared
**household**. Every record carries an `addedBy` field so you can see who did
what, but nothing is permission-gated.

**Income comes from one earner (Naimur, freelance), but planning is shared.**
So goals have no per-person ownership — every goal is drawn from one common pot.
Both people add and edit goals freely.

## 2.1 Locked decisions

| Decision | Choice |
|---|---|
| Backend | **Firebase Firestore** + Google sign-in. Realtime, offline-capable, free at this scale, and nothing for either person to manage day to day. |
| Tenancy | **Multi-tenant.** The URL is public; anyone who signs in gets their own household. No fixed household id, no config, complete isolation between them. |
| Provisioning | The app creates households itself and members are added from Settings — the console work is enable-two-services-and-paste-rules, nothing more |
| Fallbacks | A private GitHub repo as the database for anyone avoiding Google; localStorage when nothing is configured |
| Hosting | GitHub Pages from a **public** app repo — Pages won't publish from a private repo on the Free plan, and the code holds nothing sensitive |
| Income model | Freelance project payments only (irregular). No salary. |
| UI language | English |
| Goal ownership | None — everything shared |
| Currency | BDT (৳) — single currency, configurable string |

---

## 3. Glossary (the 6 nouns the whole app is built on)

| Term | Meaning |
|---|---|
| **Plan** | One month. `2026-09`. Has a title, description, notes, status. |
| **Goal** (Expense) | One thing you want to spend on in that month. Title + description + target amount + tag. |
| **Tag** | Priority class of a goal: `mandatory` / `important` / `optional`. Drives allocation order. |
| **Income** | Money event. `project` (a freelance job's payment) or `other` (gift, refund, bonus). |
| **Allocation** | A link: "৳500 from Income#12 → Goal#4". The audit ledger. |
| **Pool** | Unallocated money sitting idle. Carries forward month to month. |

Key invariant:

```
sum(allocations for an income)  ≤  income.amount
sum(allocations for a goal)     ≤  goal.targetAmount
income.amount − allocated       →  goes to Pool
```

---

## 4. The Allocation Engine (the brain)

### 4.1 Inputs

- `pool` = new income amount + existing Pool balance (optional toggle)
- `goals[]` = target plan's goals with `remaining = target − allocated`
- `strategy` = how to order goals inside a tier

### 4.2 Algorithm

```
allocate(amount, plan, strategy):

  pool = amount
  draft = []

  for tier in [mandatory, important, optional]:      # strict tier order
      items = plan.goals
                .filter(g => g.tag == tier && g.remaining > 0)

      items = sort(items, strategy)                  # see 4.3

      for g in items:
          if pool <= 0: break
          give = min(pool, g.remaining)

          if antiScatter and tier != mandatory and give < g.remaining:
              continue                               # see 4.4

          draft.push({ goal: g, amount: give })
          pool -= give

  return { draft, leftover: pool }
```

Nothing is written to the database yet — `draft` is shown in a **preview
sheet** first. User can drag amounts around, then hit Confirm. Only then do the
`allocation` documents get created.

### 4.3 Ordering strategies (inside each tier)

| Strategy | Sort | When to use |
|---|---|---|
| **Complete-first** *(default)* | `remaining` ascending | Maximises the *number* of goals fully finished. This is exactly the behaviour described: ৳1500 income, goals of ৳1200 and ৳500 → the ৳500 gets fully filled first. |
| **Deadline-first** | `dueDate` ascending | When goals have hard dates (rent, bill, EMI). |
| **Manual order** | user's drag order | Full control. |

Default is per-household, overridable per-allocation from the preview sheet.

### 4.4 Anti-scatter rule (toggle, default ON)

Without it, ৳1500 spread over five ৳2000 goals leaves you with five half-done
things and zero finished things. With it ON, a **non-mandatory** goal is skipped
if the money can't complete it, and that money moves down the list to something
it *can* finish. Anything left over lands in the Pool for next time.

Mandatory goals are always exempt — partial funding of rent still beats zero.

### 4.5 Worked example

State: September plan.

| Goal | Tag | Target | Already funded | Remaining |
|---|---|---|---|---|
| House rent | mandatory | 8,000 | 8,000 | 0 |
| Internet bill | mandatory | 1,200 | 0 | 1,200 |
| Groceries | mandatory | 500 | 0 | 500 |
| New headphones | optional | 3,000 | 0 | 3,000 |
| Date night | optional | 1,000 | 0 | 1,000 |

Income arrives: **৳1,500** (project payment).

Engine run, strategy = complete-first, anti-scatter ON:

1. Tier `mandatory`, sorted ascending → `[Groceries 500, Internet 1200]`
2. Groceries: `min(1500, 500)` = **500** → ✅ complete. Pool = 1000.
3. Internet: `min(1000, 1200)` = **1000** → 🟡 partial (mandatory, so allowed). Pool = 0.
4. Tier `optional`: pool empty, skipped.

Result: 1 goal completed, 1 advanced, ৳0 leftover.

The plan header now reads: **Funded 9,500 / 13,700 · 69%**, and the headphones
show a red chip: **⛔ Needs ৳3,000 more**.

### 4.6 Feasibility view ("ei budget e ki ki korte parbo?")

Separate from allocation. Given `funded + expectedIncome`, each goal gets a
status chip computed by running the same engine in **dry-run** mode:

| Chip | Meaning |
|---|---|
| ✅ Funded | `allocated == target` |
| 🟡 In progress | `0 < allocated < target` |
| 🔵 Achievable | dry-run with expected income completes it |
| 🔴 At risk | dry-run only partially completes it |
| ⛔ Not this month | dry-run gives it nothing |

There's also a **What-if slider**: drag an imaginary income amount and watch the
chips change live. No writes, pure computation.

---

## 5. Month Lifecycle

```
 draft ──────────► active ──────────► closed
   │                 │                   │
 planning       current month       archived, read-only
 next month     being spent
```

**On close:**

1. Goals with `allocated > spent` release the difference back to the Pool.
2. Goals that weren't fully spent are recreated in the next plan at zero funding,
   with only what's still owed as the target — if they are **mandatory** (unpaid
   rent doesn't stop being owed) or explicitly marked `rollover`. They carry a
   "from August" badge so debt stays visible rather than silent.
3. The plan is marked `closed`; the next plan is created if it doesn't exist.

Money is never dragged forward *inside* a goal. It goes to the Pool and the new
month draws from there — one tap on **Fund from pool**. The alternative leaves
ledger entries pointing at a closed plan and makes every total ambiguous.

**Recurring templates** live outside plans: `{ title, amount, tag, dayOfMonth,
active }`. Rent, internet, phone — created once, then added to any month with
one tap. The Plan screen only offers templates that month doesn't already have,
so rent can't be duplicated.

---

## 6. Data Model

Firestore, single `households/{hid}` root. All app data is scoped under it, so
the security rule is one clause and adding a third person later is trivial.

```
households/{randomId}       → { name, members: [uid, ...], createdAt }
  ├─ meta/main              → { settings }
  ├─ templates/{tid}        → recurring goal blueprints
  ├─ plans/{YYYY-MM}        → title, description, note, status, expectedIncome
  ├─ goals/{gid}            → flat, with a planId field
  ├─ incomes/{iid}
  └─ allocations/{aid}      → the ledger
```

Goals are a **flat collection** rather than a subcollection of plans, so the
whole household can be watched with six listeners and held in memory. At two
users and a few thousand documents that is cheaper than paging, and it makes the
engine trivial — it always sees complete data.

Household ids are random and never typed, shared or guessed. An account finds
its household by querying for the ones listing it as a member — see §9.

### The one rule: everything derives from the ledger

`allocations` is the only place money is recorded. Three numbers the UI needs
constantly are computed from it on every snapshot, never stored:

```
goal.allocated   = Σ allocations where goalId   = goal.id
income.allocated = Σ allocations where incomeId = income.id
pool             = Σ incomes.amount − Σ allocations.amount
```

This started as a denormalised design — counters on each goal, a `pool` document
— and it was wrong. Every operation then has to update three places atomically,
and any missed path silently invents or destroys money. Deriving instead makes
the invariant `pool + Σ allocated == Σ income` true by construction. There is a
test that hammers it through a full create/edit/delete sequence.

The cost is a sub-millisecond loop per snapshot. Worth it.

### TypeScript types

`StoredGoal` is what is persisted; `Goal` is what the engine and UI see, with
the derived field filled in. The type system therefore makes it impossible to
accidentally write a stale `allocated` back to the database.

```ts
type Tag = 'mandatory' | 'important' | 'optional';
type PlanStatus = 'draft' | 'active' | 'closed';

interface Plan {
  id: string;              // "2026-09"
  title: string;           // "September — Eid + laptop fund"
  description: string;
  note?: string;
  status: PlanStatus;
  expectedIncome: number;  // for the feasibility view
  createdAt: number;
}

interface StoredGoal {
  id: string;
  planId: string;
  title: string;
  description: string;
  targetAmount: number;
  spent: number;           // actually paid out; `allocated` is only reserved
  tag: Tag;
  category: string;        // "Food" | "Bills" | "Fun" | custom
  dueDate?: string;
  rollover: boolean;       // recreate next month if unfinished
  order: number;           // manual sort
  templateId?: string;
  carriedFrom?: string;    // "2026-08" if backlog
  createdAt: number;
  addedBy: string;
}

interface Goal extends StoredGoal {
  allocated: number;       // derived from the ledger, never persisted
}

interface StoredIncome {
  id: string;
  source: 'project' | 'other';
  title: string;           // "Landing page — ClientX"
  client: string;
  amount: number;
  receivedAt: string;
  targetPlanId: string;    // which month this money is for
  note: string;
  createdAt: number;
  addedBy: string;
}

interface Income extends StoredIncome {
  allocated: number;       // derived
}

interface Allocation {
  id: string;
  incomeId: string;
  planId: string;
  goalId: string;
  amount: number;
  auto: boolean;           // engine-generated vs hand-edited
  createdAt: number;
  createdBy: string;
}
```

**Why a ledger** instead of just a number on the goal:

- "This month's laptop fund came from the ClientX project" — full traceability.
- Deleting an income cleanly reverses everything it funded, with a dialog that
  lists exactly what is about to be undone.
- A single goal can be funded from two payments; the split is recorded, not
  averaged away.
- Per-client reporting falls out for free.

Reclaiming money — lowering a target, deleting a goal, closing a month — walks
that goal's ledger lines **newest first**, shrinking or dropping them until the
amount is reclaimed. Newest-first because the most recent allocation is the one
most likely to be a mistake, and it leaves older reconciled history stable.

One subtlety worth recording: allocations created in the same batch originally
shared a single `Date.now()`, which made "newest first" undefined and the unwind
order dependent on sort stability. Each line in a batch now gets `stamp + n`.

### Writes

All business logic lives in `store/ops.ts` as pure functions of the shape
`(db, args) => Write[]`. The repository applies that array atomically —
`writeBatch` on Firestore, one JSON write locally. Because the rules live above
the storage layer rather than inside either adapter, the two backends cannot
drift apart, and the tricky operations are directly unit-testable.

---

## 7. Screens

Mobile-first. Bottom tab bar, 5 tabs.

### 🏠 Home
- Big card: **current month** — spent vs planned, days left.
- Below it: **next month funding ring** — 69% funded, ৳4,200 to go.
- "Next up" list: the 3 nearest unfunded goals.
- FAB: `+ Income` (the most frequent action).

### 📅 Plan
- Month switcher at top (‹ Sep 2026 ›); tapping the title edits the plan.
- Summary card: allocated / planned, funded %, mandatory coverage chip.
- **What-if slider** — drag an imaginary amount, watch every status chip move.
- Goals grouped by tag. Each row: title · progress bar · `৳500 / ৳1,200` ·
  status chip · tag, category, carried-from and due-date chips.
- Tap a row to edit, including "paid so far".
- Actions: `+ Goal`, `Fund from pool`, `Add N recurring`, `Close month`.

### 💰 Income
- Timeline of project payments, grouped by month, with client avatars.
- Tap `+` → form: project title, client, amount, date, target month, note.
- On save → **Allocation Preview Sheet** slides up:
  - engine's draft, line by line, editable amounts
  - live "৳X unallocated" counter
  - strategy dropdown to re-run
  - `Confirm` writes the ledger; `Skip` sends it all to Pool.

### 📊 Insights
- Earned / assigned / spent tiles.
- Month-by-month bars, split spent vs reserved vs unfunded.
- Category breakdown and income per client.
- Mandatory-coverage streak — "5 months in a row, all mandatory goals funded."

Charts are plain CSS bars. A charting library would have doubled the bundle to
draw six horizontal rectangles.

### ⚙️ Settings
- Household name, currency.
- Default strategy, anti-scatter toggle.
- Recurring templates CRUD, categories.
- Storage mode — honest about whether data is synced or device-only.
- Export JSON / import JSON (escape hatch — your data is never locked in).

### Design language
- Dark-first, near-black `#0B0E14` surfaces, one accent (teal/violet).
- Tag colours: mandatory = red-ish, important = amber, optional = slate.
- Rounded-2xl cards, generous spacing, no dense tables on mobile.
- Numbers in a tabular-figures font so columns line up.
- Micro-animation on the funding ring when an allocation lands — the one moment
  worth celebrating.

---

## 8. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Build | **Vite + React 19 + TypeScript** | Fast, static output, zero config for GH Pages. |
| Styling | **Tailwind CSS v4**, hand-rolled primitives | shadcn/ui was dropped — a dozen short components share one token set and are easier to keep consistent than a generated library. |
| State | **Zustand** + repo listeners | Small, no boilerplate. The repository is the source of truth. |
| Data | **Firebase Firestore** (free Spark tier) | Realtime sync between two phones, offline persistence built in, generous free quota (2 people ≈ 0.1% of it), and no merge logic to maintain. A private GitHub repo is the alternative for anyone avoiding Google. |
| Auth | **Firebase Auth — Google sign-in** | No passwords to build or leak, and it gives every device a stable UID to key membership on. |
| Icons | 12 inline SVGs | An icon package for twelve glyphs isn't worth the bytes. |
| Charts | CSS bars | Same reasoning. |
| PWA | vite-plugin-pwa | Installable on Android ("web apk"), offline-capable, splash + icon. |
| Tests | Vitest | 54 tests, all on money logic. |
| Hosting | **GitHub Pages** via GitHub Actions | Free, push-to-deploy. |

Bundle: **78 KB gzipped** without Firebase, and the Firestore SDK is a separate
dynamically-imported chunk — a local-only install never downloads it.

### Deploy pipeline

```
git push main
   └─► GitHub Actions: npm ci → npm test → npm run build → upload dist/
        └─► GitHub Pages → https://<user>.github.io/expencia/
```

`vite.config.ts` sets `base: '/expencia/'`. There is no router and no `404.html`
hack — navigation is tab state, so a refresh always lands on a real file.

### Project layout

```
expencia/
├─ .github/workflows/deploy.yml
├─ firestore.rules
├─ public/                    icons, favicon
├─ src/
│  ├─ app/                    App shell, tab bar, sign-in gate
│  ├─ engine/                 pure money logic — no React, no Firebase
│  │  ├─ allocate.ts             the engine + preview revision
│  │  ├─ feasibility.ts          status chips, plan summaries
│  │  ├─ rollover.ts             month close, template expansion
│  │  ├─ period.ts               "YYYY-MM" helpers
│  │  ├─ money.ts                rounding and formatting
│  │  └─ *.test.ts
│  ├─ lib/sync/               everything about reconciling two devices
│  │  ├─ merge.ts                merge + repair, pure and tested
│  │  ├─ github-api.ts           Contents API client
│  │  └─ connection.ts           repo/token settings for this device
│  ├─ lib/repo/               storage behind one interface
│  │  ├─ types.ts                Repo + Write contract
│  │  ├─ cache.ts                localStorage, updatedAt stamps, tombstones
│  │  ├─ local.ts                device-only
│  │  ├─ github.ts               private repo as database
│  │  └─ firestore.ts            optional Firebase backend
│  ├─ store/
│  │  ├─ ops.ts                  every money operation → Write[]
│  │  ├─ hydrate.ts              derives allocated / pool from the ledger
│  │  ├─ useStore.ts             Zustand
│  │  └─ ops.test.ts
│  ├─ features/               one folder per screen
│  └─ components/             ui.tsx primitives, icons.tsx
└─ docs/ARCHITECTURE.md
```

`engine/` and `store/ops.ts` never import Firebase or React. That boundary is
what makes the money rules testable without a database, identical across both
backends, and cheap to port if Firestore ever needs replacing.

The engine is deliberately **pure TypeScript with no Firebase imports** — it
takes plain objects and returns a draft. That makes the money logic unit-testable
without mocking a database, and keeps a future backend swap cheap.

---

## 8.5 The alternative backend: syncing without a server

Not the default — Firestore is. This exists for anyone who'd rather not depend
on Google, and because writing it forced the storage boundary to be genuinely
backend-agnostic, which was worth it on its own.

The GitHub backend is the localStorage adapter plus a reconciler. Writes land in
the cache immediately; the network is an afterthought. One sync cycle is:

```
read db.json (+ sha)  →  merge with local  →  write if different
```

Not split into push and pull. A single idempotent operation is much harder to
get subtly wrong than two paths that have to agree, and merging is cheap.

`sha` is the optimistic lock. A write quoting a stale one is rejected, and the
handler re-runs the **whole cycle** rather than retrying the write — the second
read sees the other phone's commit and folds it in. Retrying the write alone
would silently overwrite them.

Triggered on: app open, tab becoming visible, `online`, ~1.5s of quiet after a
change, and a 60s poll. Debouncing means a burst of edits becomes one commit.

### Merge rules

1. **Union by id** — neither side loses anything.
2. **Newer `updatedAt` wins** on a clash; exact ties go to local, so the device
   in your hand never appears to undo the edit you just made.
3. **Tombstones beat older documents.** Deletes are recorded, because a plain
   union would have the other phone helpfully restore whatever you deleted.
4. Output is **sorted by id** so both devices serialise byte-identically —
   otherwise they would push cosmetic "fixes" at each other forever.

### Then repair

A union of two valid ledgers is not necessarily a valid ledger. Both of you
allocate the same ৳1,500 payment at the same moment: each side was correct
alone, together they claim ৳3,000 that does not exist.

So every merge ends by re-checking the two ceilings —

```
Σ allocations per income ≤ income.amount
Σ allocations per goal   ≤ goal.targetAmount
```

— unwinding the excess newest-first, the same rule used when you lower a target
by hand. Lines orphaned by a concurrent delete are dropped, returning their
money to the pool. `repair` is idempotent and deterministic, so both phones
independently arrive at the same answer.

The tradeoffs, stated plainly: the token sits in localStorage, sync is polled
rather than pushed, and the data repo accumulates a commit per sync. In exchange
there is no third party, no bill, and `git log` is a complete audit trail.

---

## 9. Security Model

Firebase web config (apiKey etc.) is **public by design** — it's an identifier,
not a secret, and every deployed Firebase app ships it. Access is controlled
entirely by rules:

Everything hangs off one household document holding nothing but a name and a
member list. The full rules are in [`firestore.rules`](../firestore.rules); the
shape is:

```js
match /households/{hid} {
  allow get:    if isMember();
  allow list:   if isMember();          // see below
  allow create: if signedIn() && members() == [request.auth.uid];
  allow update: if isMember() && members().size() >= 1;
  allow delete: if false;

  match /{document=**} {
    allow read, write: if request.auth.uid in
      get(/databases/$(database)/documents/households/$(hid)).data.members;
  }
}
```

### Multi-tenancy without a directory

The deployment is a public URL, so it has to serve any number of unrelated
households and keep them invisible to each other. There is no fixed household
id and nothing to configure.

The trick is `allow list`. Firestore evaluates rules **per candidate document**
and rejects any query it cannot prove will only return permitted ones. So
`where('members', 'array-contains', <own uid>)` is accepted — every document it
could return satisfies `isMember()` — while a bare listing of `households` is
refused outright. That single line gives each account a private lookup of "which
households am I in" with no directory to leak and no id to guess.

### Why it provisions itself

The obvious alternative — create each household by hand in the console — means
anyone setting this up has to understand Firestore's data browser before adding
a single expense. That's a bad first five minutes, and it doesn't scale past one
household anyway.

So the rules allow a **bootstrap**: you may create a household only with
yourself as its sole member. New accounts are asked outright whether they're
starting one or being invited into one; being invited just means an existing
member pastes the UID the app showed them.

Deliberately *not* auto-creating on first sign-in: a partner who signs in before
the invite arrives would otherwise land in their own silent empty household, and
then belong to two once it did.

### Blast radius

Someone with the config and a Google account can create their own empty
household. That is the entire extent of it — they cannot read yours, enumerate
it, guess into it, or join without an existing member adding them.

The real cost of a public URL is quota, not privacy: everyone shares the
project's free tier (50k reads, 20k writes a day). Spark has no billing
attached, so exhaustion means the app pauses until the daily reset, never a
charge. An email allowlist in the rules closes it off if that ever matters.

Either backend can be swapped for a Cloudflare Worker + D1 with near-zero
changes, because all the money logic sits above the storage interface.

---

## 10. Edge Cases Already Decided

| Case | Behaviour |
|---|---|
| Income deleted after allocating | One batch deletes every child allocation; goal funding and the pool re-derive. The confirm dialog lists each goal and amount being reversed. |
| Income lowered below what it funded | The difference is unwound from its newest ledger lines before the edit lands. |
| Goal amount reduced below `allocated` | Excess released back to the pool, with the amount shown in the editor before saving. |
| Goal deleted with money in it | Its ledger lines go; the money reappears in the pool. Never silently vanishes. |
| One goal funded by two payments | Split across both, recorded as two ledger lines, oldest income drawn first. |
| Both people edit the same goal at once | Newer `updatedAt` wins; the loser's version is simply replaced. Fine at two users. |
| Both people allocate the same payment at once | The merge unions both, then repair unwinds the excess newest-first so the income is never over-spent. |
| One deletes a goal while the other funds it | The goal stays deleted; the orphaned ledger line is dropped and its money returns to the pool. |
| Offline while adding income | The write lands in localStorage and the sync badge says so. It pushes on reconnect. |
| Two phones push within the same second | The second write is rejected on a stale `sha`; the cycle re-runs, re-reads, and merges instead of overwriting. |
| Token expires | Sync stops with a clear message; local edits keep working and flush once a new token is entered. |
| `db.json` hand-edited into invalid JSON | Sync fails loudly rather than wiping it, and says to fix or delete the file. |
| Income for a month with no plan yet | The plan is created on demand in `draft`. |
| Money left after every goal is funded | Sits in the pool, surfaced on Home and on the Income tab. |
| Mandatory goal never gets funded | Carries to next month as backlog with a "from August" badge; Insights tracks the broken streak. |
| Allocations sharing a timestamp | Each line in a batch gets `stamp + n`, so unwind order is always defined. |
| Two currencies | Out of scope. Single currency per household. |

---

## 11. Build Status

**Shipped**

- Vite + React + Tailwind scaffold, PWA manifest and icons
- Allocation engine with tier order, three strategies, anti-scatter — 83 tests
- Repository layer: Firestore, GitHub and localStorage behind one interface
- Multi-tenant households: create-or-join onboarding, in-app member management,
  switching and leaving, all isolated by a membership query
- Serverless sync for the GitHub backend: merge, tombstones, repair pass,
  sha-based conflict handling
- Derived ledger (goal funding, income usage, pool) with an invariant test
- Mobile audit at 320px and 375px: 44px targets, 16px inputs, no overflow
- Plan / goal / income CRUD, allocation preview sheet, fund-from-pool
- Feasibility chips and the what-if slider
- Recurring templates, month close with carry-forward backlog
- Insights, settings, JSON export/import
- Firestore rules, GitHub Actions deploy to Pages

**Not built yet**

- Drag-to-reorder goals (the `order` field and `manual` strategy are wired; only
  the drag interaction is missing)
- Auto-close on the 1st — closing is a manual button for now, which is safer
  while the rules are still being trusted
- Push reminders before due dates
- Receipt photo attachments
- Light theme

---

## 12. What has to be done by hand (~10 min, once)

Everything else is code. These involve creating resources and accepting terms on
a personal account, so they aren't automatable:

1. **Firebase project** — create it, enable Firestore and Google sign-in, paste
   [`firestore.rules`](../firestore.rules), copy the web config. No documents
   are created by hand, and there is no household id to choose.
2. **Public app repo** — `expencia`, Pages source *GitHub Actions*, Firebase
   config as Actions secrets.
3. **Authorized domain** — add `<user>.github.io` in Firebase Auth settings, or
   sign-in works locally and fails in production.
4. **Start a household**, then add your partner: they sign in, send you the code
   the app shows them, you paste it under Settings → Members.

Step-by-step in [`README.md`](../README.md), and written up as a delegable brief
in [`SETUP-PROMPT.md`](SETUP-PROMPT.md).
