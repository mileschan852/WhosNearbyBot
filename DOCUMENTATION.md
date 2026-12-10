# Who's Nearby GUI — Documentation

Single source of truth for this repository. It replaces `README.md`,
`CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md` and every file that used to
live under `docs/`; those have been merged here and removed. Code stays in its
own files; only documentation is consolidated.

`docs/screenshots/` remains only because it holds image assets referenced from
this file. It contains no prose.

Last consolidated: 2026-12-10, source `main` at `db31cd2`.

---

## 1. What this repository is

The Telegram Mini App interface for **Who's Nearby** and the **HKMO Date**
launch shell. One React application, two entry configurations, one shared
backend.

| Thing | Where |
| --- | --- |
| Production (canonical and only) | https://mileschan852.github.io/WhosNearbyBot/ |
| Backend | [`dating-app-backend`](https://github.com/mileschan852/dating-app-backend) (private): Cloudflare Worker + Supabase |
| HKMO Date shell | [`HKMODate`](https://github.com/mileschan852/HKMODate): launch page that loads this build |
| Worker host | https://whosnearbybot.mileschan852.workers.dev |
| Worker health | `GET /api/health` → `{"ok":true,"version":"rls-hardened-1.2"}` |
| Supabase project | `uslxmetypzqnuutbgbkl` (WhosNearby, ap-southeast-2) |

This repository is the GUI only. It holds no credentials, no database rules and
no server logic. Anything under `public/` or `src/` is served to the browser and
must be treated as public.

---

## 2. What the app does

| Area | What it is |
| --- | --- |
| Discovery grid | Cards of people nearby, each with a green online dot when seen in the last 15 minutes |
| Status bar | Under the header: users online, then tickets, then the wallet's Gram balance, and the caller's tier |
| Map | Leaflet map with party and cruising-spot pins plus activity reports |
| Daily swipe | One-at-a-time card deck over the same nearby pool |
| Filters | Gender, age, height, role, safety, playstyle, location, group size, M2M preference matching |
| Profile | Birth date, identity, measurements, preferences, mode (browsing / online / meet-up) |
| Wallet | TON Connect wallet with a live Gram balance in the status bar |
| Wheel of fortune | Spin for VIP, filter unlock, invisible mode or a hidden name |
| Flying messages | Short paid messages that scroll across everyone's screen |
| Known | One-time "we have met" requests with karma |
| Admin | Map-activity reports, party price, ticket gifts, profile reset, roles, app settings |

Everything paid runs through Telegram Stars or TON via the Worker. The GUI never
decides an entitlement; it renders what the Worker returns.

---

## 3. Stack

| Layer | Choice |
| --- | --- |
| UI | React 19, TypeScript 6 |
| Build | Vite 8; `tsc -b` typechecks before every build |
| Styling | Inline styles plus one `index.css`; no CSS framework |
| Map | Leaflet 1.9 via react-leaflet 5, marker clustering |
| Wallet | `@tonconnect/ui-react` 3 |
| Tests | `node --test` (unit, contract and real-Chromium browser suites) |
| Lint | oxlint |
| Hosting | GitHub Pages (the only host) |

---

## 4. Repository layout

```
.
├── index.html                  Entry document; loads the Telegram SDK and config
├── public/
│   ├── config.json             Entry definitions (Who's Nearby + HKMO Date)
│   ├── favicon.png             Icon, also the TON Connect manifest image
│   └── tonconnect-manifest.json
├── src/
│   ├── App.tsx                 Application shell, state, admin UI, screens
│   ├── main.tsx                Mount + runtime config loading
│   ├── index.css
│   ├── assets/                 Star-menu app icons
│   ├── components/             ErrorBoundary, MapView, PaymentReviewPanel
│   ├── config/
│   │   ├── entries.ts          Entry config schema + resolution
│   │   ├── app-modules.js      Module toggles
│   │   ├── star-menu.js        Star menu item schema
│   │   └── resolve-app-entry.js
│   ├── modules/
│   │   ├── status-bar/         The thin bar under the header
│   │   ├── nearby-grid/        Grid + daily swipe
│   │   ├── map/                Map view and activity copy
│   │   ├── grid-filter/        Filter button shell
│   │   ├── navigation/         Bottom navigation
│   │   ├── star-menu/          Wheel of fortune panel
│   │   ├── profile-completion/ Profile form
│   │   ├── flying-message/     Flying message composer
│   │   └── wallet/             TON Connect wallet
│   └── utils/                  Pure helpers (filters, storage, entitlements)
├── scripts/                    Build artefacts, publish guard, benchmarks
├── test/                       node:test suites (*.test.mjs)
├── docs/screenshots/           Illustrative UI images used by this file
└── publish-target.json         Which repository/branch a publish may target
```

---

## 5. Architecture

```
┌──────────────────────────┐        ┌──────────────────────────┐
│  WhosNearbyBot           │        │  HKMODate                │
│  React GUI (this repo)   │        │  Launch shell            │
│  · components, filters   │        │  · docs/index.html       │
│  · config.json entries   │        │  · docs/config.json      │
│  · GitHub Pages          │        │  · GitHub Pages          │
└───────────┬──────────────┘        └───────────┬──────────────┘
            │  loads the shared build           │ loads the shared build
            └──────────────┬────────────────────┘
                           ▼
             ┌────────────────────────────┐
             │  dating-app-backend        │
             │  Cloudflare Worker         │
             │  · auth (initData HMAC)    │
             │  · payments / Telegram API │
             │  · admin authorization     │
             └─────────────┬──────────────┘
                           ▼
             ┌────────────────────────────┐
             │  Supabase (Postgres)       │
             │  profiles, app_settings,   │
             │  app_roles, spin_*, …      │
             │  RLS + security-definer    │
             └────────────────────────────┘
```

The GUI holds no service credential. Every read and write that needs one goes
through the Worker, which authenticates the caller from
`Telegram.WebApp.initData` before touching Supabase with its service-role key.

HKMODate does not contain a second copy of the React app. It is a launch page
plus its own `config.json`, and it loads the build published by this repository.
Shared interface changes are therefore made here, once.

### Startup sequence

1. `index.html` starts fetching `./config.json` during HTML parsing and loads
   `telegram-web-app.js` deferred (never blocking first paint).
2. `main.tsx` awaits that fetch, validates the config (`src/config/entries.ts`),
   and resolves which entry to render from the Telegram start parameter, then a
   query parameter, then `defaultEntryId`.
3. `App.tsx` reads `Telegram.WebApp.initData`. Without it the app shows the
   "open from Telegram" screen and stops.
4. `POST /api/auth` verifies the initData signature server-side, upserts the
   profile, and returns the caller's own profile, role, global VIP expiry,
   pending reward notices, `telegramPremium`, and the admin-editable
   destinations.
5. The app requests location, saves it, then loads `/api/nearby`, `/api/spin/state`
   and the rest of the screen data.
6. A 12-second watchdog in `index.html` replaces the loading screen with an
   explicit error if the bundle never mounts.

### Frontend structure

`App.tsx` is a single large component: it owns session state, the screens, the
filters, the admin dialogs and the modals. Everything pure lives in
`src/utils/*.js` so it can be tested without React.

| Module | Responsibility |
| --- | --- |
| `status-bar` | Thin bar under the header: tickets, online count, Gram, tier |
| `nearby-grid` | Grid cards and the daily swipe deck |
| `map` | Leaflet map, party and cruising-spot pins, activity reports |
| `grid-filter` | The filter button and its dropdown shell |
| `navigation` | Bottom navigation (grid, swipe, chat, wallet, map) |
| `star-menu` | The wheel of fortune rail and dialog |
| `profile-completion` | The profile form, used for setup, edit and admin edit |
| `flying-message` | Composer and overlay for scrolling messages |
| `wallet` | TON Connect button and balance |

`src/config/` holds schema-level knowledge: entry resolution, module toggles,
star-menu validation. A bad `config.json` fails loudly at load rather than
rendering half an app.

### State and data flow

- **Session** — `currentUser`, `isAdmin`, `isVip`, `vipExpiry`, `globalVipUntil`,
  `filterSubUntil`. Set from `/api/auth` and refreshed on relevant actions.
- **Discovery** — `users` from `/api/nearby`, then filtered client-side through
  `checkFilterPass` and the visibility helpers.
- **Derived** — `onlineUserCount` (profiles seen in the last 15 minutes),
  `statusTier` (admin/VIP → unlocked → free), `effectiveDestinations` (stored
  settings, falling back to the entry config).
- **Persistence** — filter preferences and language live in `localStorage` under
  namespaced keys; the user id is cached so a returning user paints instantly.

The server is the only authority for entitlements.
`src/utils/access-entitlements.js` computes what the UI *shows*; the Worker
independently decides what is *allowed*.

### Filter semantics

`src/utils/preference-filters.js` is shared by the filter panel, the profile card
pills and the map. Two rules matter:

- A profile whose own role is **Versatile** matches every role filter, because it
  will play either part.
- **VT/VB** mean "Top or Versatile" / "Bottom or Versatile".

The role filter has no separate "Off" value. The unfiltered state *is* the Slut
role, so the single role button reads **Slut(off)** when no filter is applied,
and cycling past Side clears the filter. `matchesRoleFilter` still accepts
`null`, `''` and legacy `'Off'` values so stored preferences from older clients
keep working.

### Trust boundaries

| Boundary | Rule |
| --- | --- |
| Browser → Worker | Every state-changing call carries `initData`; the Worker verifies the HMAC before reading the body's intent. |
| Worker → Supabase | Service-role key, server-side only. Contains SECURITY DEFINER functions that enforce product rules (spin odds, giveaway eligibility) in SQL. |
| Browser → Telegram | Only `openTelegramLink` / `openInvoice` / `openLink`. The GUI never calls the Bot API. |
| Public files | `public/config.json` and everything in `src/` is visible to every user. No secrets, no prices, no rules. |

Anything a client could lie about must be re-checked server-side. Two examples
that follow this rule: a spin's prize is chosen in SQL, and a giveaway's
eligibility is enforced by a database trigger, not by the button that started it.

### Rendering and performance

- The map and the swipe deck are **lazy-loaded** so the grid paints first.
- `index.html` starts the config fetch before the bundle parses, removing one
  round trip from first paint.
- The app is one bundle plus code-split map/wallet/profile chunks; there is no
  server-side rendering because the Mini App is always a logged-in SPA.
- `scripts/benchmark-mobile-startup.mjs` records the startup budget (section 12).

### Shared build artefacts

`npm run build` ends with `scripts/create-shared-gui.mjs`, which writes a build
version and the loader artefacts HKMODate consumes.
`scripts/check-hkmodate-loader.mjs` and `test/hkmodate-published-assets.test.mjs`
guard that contract, so a shared-build change cannot silently break the HKMO
Date shell.

---

## 6. Screens

Every user-visible surface, in the order a new user meets them.

| # | Screen | When it shows | Code |
| --- | --- | --- | --- |
| 1 | **Loading** | `config.json` is being fetched and validated | `src/main.tsx`, `src/App.tsx` |
| 2 | **Open from Telegram** | `Telegram.WebApp.initData` is empty | `src/App.tsx` |
| 3 | **Location required** | Location permission not granted; nothing else renders | `screen-location-required` |
| 4 | **Profile completion** | `dob` missing, or an admin reset flagged the profile | `src/modules/profile-completion/` |
| 5 | **Discovery** | Everything else | the shell in `src/App.tsx` |

The under-18 gate is a hard stop: it is enforced server-side on the profile and
the client only renders the block screen.

### Discovery shell

A fixed header (label, language globe, admin gear for admins) and a status bar
sit above one of three discovery views; a five-slot bottom navigation sits below.

- **Status bar** — read-only, directly under the header: 🎟 tickets, 🟢 online,
  💎 Gram balance, and the tier badge on the right. There are no buttons in it.
- **Grid** (`view === 'grid'`) — card grid of nearby people. Each card shows
  derived age, rounded distance, activity and interests, plus a green online dot
  when the profile was seen within 15 minutes. Exact coordinates are never sent
  to the client. `src/modules/nearby-grid/NearbyGridModule.tsx`.
- **Daily swipe** (`view === 'swipe'`) — one card at a time over the same nearby
  pool. Requires a profile photo (`dailySwipePhotoRequired`) and remembers its
  position for the day in `src/utils/daily-swipe-session.js`.
- **Map** (`view === 'map'`) — Leaflet map with clustered profile markers plus
  party and cruising-spot pins. Parties carry a host-set description;
  suggestions become permanent after enough distinct confirmations, otherwise
  they expire. Invisible users are hidden from the map but can still see it.
- **Bottom navigation** — five slots, each toggleable by module config: grid,
  swipe, chat (opens the configured chat URL), wallet, map.

### Profile and person views

| Surface | What it does |
| --- | --- |
| **Profile form** | Birth date, identity, measurements, preferences, mode. Section order and identity lock come from `config.json`. |
| **Profile card** | Full details of one person, with actions: open Telegram chat, send an interest, mark Known, private note. |
| **Private note** | A note only the caller can see, stored in the browser under `whos_nearby_private_note_<viewerId>_<targetId>`; it never leaves the device. |
| **Known** | One-time "we have met" request with karma. Dialogs cover yes/no, recommend / not recommend, retry and blocking. |

### Paid and reward surfaces

| Surface | What it does |
| --- | --- |
| **Star menu / wheel** | Fixed wheel entry plus up to three configured external app actions. A spin costs 100 Stars or 1 TON. |
| **Payment review** | Shows a Stars or TON payment awaiting confirmation and polls until the grant lands. |
| **Wallet** | TON Connect wallet. Its live Gram balance appears in the status bar. |
| **Filter paywall** | Paid filters unlock via subscription, VIP, or a wheel prize. |
| **Privacy controls** | Hide age or go invisible, each with an expiry; both are paid. |

Every entitlement above is decided by the Worker and only rendered here. The
client never grants access to itself.

### Community surfaces

| Surface | What it does |
| --- | --- |
| **Flying messages** | Short paid messages that scroll across every screen. Wheel wins are announced this way too. |
| **Language picker** | English, 简体中文, 繁體中文, 日本語, 한국어, Русский. A manual choice is stored and outranks the Telegram locale. |
| **Help overlay** | Per-screen explainer opened by the help button. |

### Wheel of fortune and status bar detail

The star menu keeps its three external actions and its ticket slot; that slot is
now a spin wheel rather than a raffle ticket. One spin costs 100 Telegram Stars
or 1 TON and requires a Telegram username. The wheel rolls four prizes in three
durations (VIP, name hiding, filter unlock and invisible mode, at 30, 7 and 1
days), and the odds are enforced in the database, not the browser. They are not
printed in the app.

Status bar counters:

- **🎟 Tickets** — spendable spins, the same number the wheel shows.
- **🟢 Online** — how many profiles are showing the green dot in the caller's grid
  right now, i.e. seen within the last 15 minutes.
- **💎 Gram** — the connected wallet's live on-chain balance, rounded to two
  decimals, read from the public TonAPI account endpoint. With no wallet it shows
  a dash rather than a zero.
- **Tier badge** — `VIP` (admin reads as VIP), `Unlocked` for a paid or
  filter-subscribed account, otherwise `Free`.

There is no Stars-spent tile: it described money already gone.

---

## 7. Configuration

Entries live in `public/config.json`. Each entry sets its bot key, profile mode,
chat URL, module toggles, profile defaults and star-menu items.

### What the config can change

- Entry ID and display label.
- `botKey` (the registered Worker instance ID) and `profileMode`
  (`nearby` or `hkmodate`).
- Optional `useConfiguredLabelForHeader`.
- Telegram start-parameter and query-string routing between entries.
- Chat destination, TonConnect manifest URL, and up to three external Star-menu
  actions after the fixed wheel entry.
- The four optional GUI modules: `gridFilter`, `map`, `starWheel`,
  `flyingMessage`. Omitted module flags default to enabled. `starRaffle` is still
  accepted as an alias of `starWheel` so older configs keep working.
- The interface language list; a manual choice is stored in the browser's
  `whos_nearby_lang` key and outranks the Telegram locale on every later start.
- Profile-setup defaults, identity lock presentation, and section order
  (`titleKey`, `warningKey`, `defaultGender`, `defaultSeeking`, `lockIdentity`,
  `sectionOrder`).

This config does not define arbitrary profile fields, custom preference tags or
their labels.

**Three destinations that used to be hardcoded now come from the database** and
are edited in Admin Menu → App settings: channel link (grant notices), chat
button target (bottom-nav chat button), notify channel (where grants are posted
and pinned). The Worker returns them at sign-in; the GUI falls back to the
entry's configured values if that lookup fails.

### Production and security boundaries

`public/config.json` is public. It must not contain bot tokens, database
credentials, Worker URLs, payment rules, access grants, or private user data. A
hidden module or UI lock is not a security control.

The stock template points to the shared production backend. A public clone does
not receive an isolated database, Worker, bot identity, or wheel balance. Do not
change `botKey` to an unregistered ID and assume it will work: an additional bot
must first be registered by the backend owner.

### Before publishing a clone

1. Create the copy from the `WhosNearbyBot` template.
2. Change `publish-target.json` to the clone's repository and `main` branch
   before installing dependencies.
3. Keep the existing production entry identity unless the backend owner has
   registered a separate bot instance.
4. Run `npm ci`, `npm test`, `npm run lint`, `npm run build`.
5. Enable GitHub Pages with GitHub Actions in the clone and verify its deployment.

Example module settings:

```json
{
  "modules": {
    "gridFilter": true,
    "map": false,
    "starWheel": true,
    "flyingMessage": false
  }
}
```

Disabling a module hides its GUI section only; it does not erase saved data,
cancel server-side activity, or change backend permissions.

---

## 8. Environment variables

The GUI ships **no secrets** and reads no provider credentials.

| Variable | Where | Purpose |
| --- | --- | --- |
| `PAYMENT_WORKER_URL` (code constant) | `src/App.tsx` | Base URL of the Worker. Deliberately a reviewed constant rather than an env var. |
| `CHROMIUM_PATH` | shell | Browser binary for `*.browser.test.mjs`. Defaults to `chromium` on `PATH`. |
| `CI` | shell | Set by GitHub Actions. |
| `PAGES_URL` | deploy script | `scripts/check-published-pages-assets.mjs` fetches the deployed site afterwards. |
| `GITHUB_REPOSITORY`, `GITHUB_REF` | deploy script | The publish-target guard; set by Actions. |
| `GITHUB_STEP_SUMMARY` | deploy script | Where the HKMO Date asset check appends its result table. |

`WHOS_NEARBY_GUI_REPO_PATH` is **not** read here; it belongs to
`dating-app-backend`, whose admin tests read this repo's `public/config.json`.

See `.env.example`, which lists exactly these names. The Worker's own secrets
live in Cloudflare Worker secrets; see section 11.

---

## 9. Local setup, tests and deploy

Node 20.19+ (22 LTS recommended; 24 also works).

```bash
npm ci          # also installs the pre-push publish guard
npm run dev     # Vite dev server on http://localhost:5173
```

`npm ci` runs `scripts/install-publish-guard.mjs`, which configures the
`gui-publish` remote and the pre-push hook that refuses a push to the wrong
repository or branch. Run `npm run setup:publish-guard` again after changing
`publish-target.json` or your remotes.

Opening the dev server in a plain browser works for layout work. Anything that
needs `Telegram.WebApp.initData` (sign-in, payments, admin) needs the Mini App
context: use Telegram, or point the app at a stubbed Worker as the browser tests
do.

```bash
npm test        # every suite
npm run lint    # oxlint
npm run build   # tsc -b && vite build && shared artefacts
```

The suite mixes three kinds of test:

1. **Unit** — pure helpers under `src/utils/`, executed directly.
2. **Contract** — assertions against shipped source text and compiled
   components, so a change in real code fails the test rather than diverging
   from a copy.
3. **Browser** — real Chromium against a mocked Worker, driving the actual app
   (`*.browser.test.mjs`). These skip when no Chromium is installed.

Last known run: **252 tests, 252 pass, 0 fail.**

### Deploy

Pushing `main` triggers `.github/workflows/deploy.yml`, which verifies the
publish target, installs, builds, runs the tests, checks the HKMO Date loader
contract, deploys `dist/` to GitHub Pages, then re-fetches the deployed site to
prove `index.html` and its hashed assets resolve.

```bash
git push gui-publish main
```

The pre-push guard rejects an implicit main push, a mismatched repository, a
deletion, or a non-fast-forward update.

There is no second host. GitHub Pages is what Telegram launches, what HKMO Date
loads, and what the post-deploy checks read.

### Commit and review conventions

- Start from the current `main`; inspect `git status` and the diff before edits.
- Keep each commit one idea. Documentation-only commits do not deploy the Worker.
- Run `npm test` and `npm run lint` before pushing; the workflow repeats them.
- Never bypass the publish guard with `--no-verify`.

---

## 10. Data model

The tables this GUI reads and writes, as they exist in the **WhosNearby**
Supabase project (`uslxmetypzqnuutbgbkl`, `ap-southeast-2`). The GUI never talks
to Supabase; every table is reached through the Worker, which authenticates the
caller first and uses its service-role key. RLS is enabled on all of them;
`anon` and `authenticated` have no grants.

### `profiles`

One row per Telegram account, keyed `tg_<telegram_id>`: `id`, `name`,
`username`, `avatar`, `lat`, `lng`, `last_seen`, `gender`, `seeking`, `dob`,
`height`, `weight`, `role_pref`, `safety_pref`, `playstyle_pref`, `where_pref`,
`how_many_pref`, `non_man_mode`, `is_underage`,
`hide_age` + `hide_age_expiry`, `hide_name` + `hide_name_expiry`, `grid_visible`,
`map_visible`, `invisible_expiry`, `filter_sub_expiry`,
`edit_profile_pass` + `edit_profile_expiry`, `vip_expiry`, `private_notes`,
`karma`, `created_at`, `profile_update_offer_at`,
`profile_completion_skipped_after_reset`, `updated_at`.

`last_seen` drives the online dot (seen ≤ 15 min). `created_at` matters beyond
bookkeeping: a ticket giveaway records a reference instant and only accounts
whose `created_at` is at or before it are eligible. Accounts created later are
excluded by a database trigger, not just by the Worker.

### Settings

`app_settings` — key/value: `global_vip_until`, `force_reset_after`,
`flying_message_price`, `map_party_post_price_botA`/`_botB`,
`channel_url_botA`/`_botB`, `chat_url_botA`/`_botB`,
`notify_channel_botA`/`_botB`. Reads are public (clients need
`global_vip_until`); writes go through the Worker's service-role key only.

`app_roles` — `username` (PK, lowercase), `role` (`admin`/`vip`), `expires_at`
(NULL = permanent VIP), `created_at`. The owner (`mileschan852`) is immutable and
always admin.

`app_instance_registry` — `instance_id` (PK: `botA`, `botB`, or a provisioned
id), `bot_username`, `display_name`, `profile_mode`,
`announcement_destinations` (jsonb), `data_scope`, `enabled`. Unknown or
disabled ids fail closed.

### Spin wheel

- `spin_credits` — `tg_id` (PK), `chances`, `expires_at` (NULL = no expiry),
  `updated_at`.
- `spin_intents` — purchase intents: `rail` (`stars`/`ton`), `amount`, `status`,
  `telegram_payment_charge_id`, `tx_hash`.
- `spin_awards` — one row per spin: `prize_key` (`vip`/`hide_name`/`filter`/
  `invisible`), `duration_days`, `expires_at`.
- `spin_giveaways` — created by migration 061: `instance_id`, `tickets`,
  `recipients`, `reference_at` (eligibility cutoff), `created_by`.
- `raffle_tickets` — historically the paid-raffle ledger, now also the giveaway
  ledger: `source` (`purchase`/`granted`), `giveaway_id`, `granted_by`. A
  `raffle_tickets_source_shape` check forces paid rows to carry their purchase
  fields and granted rows to carry `giveaway_id` and no charge. A `before insert`
  trigger refuses a granted row whose account registered after its giveaway's
  `reference_at`.

### Map, social, payments

- Map: `map_party_posts`, `map_party_post_intents`, `map_cruising_spots`,
  `map_cruising_spot_votes`, `map_activity_reports`,
  `map_activity_moderation_events`.
- Social: `profile_interests`, `profile_known_requests`,
  `profile_known_self_reviews`, `flying_messages`, `flying_message_intents`,
  `flying_message_cooldowns`.
- Payments: `transactions` (`telegram_payment_charge_id` unique, the idempotency
  key), `purchases`, `payment_refund_events`, `ton_payment_intents`,
  `pending_pass_purchases`, `pending_access_rechecks`, `vip_grant_notices`,
  plus the retired raffle tables retained as a payment audit trail and
  `schema_migrations`.

### What the GUI reads through the Worker

| GUI need | Worker route | Tables |
| --- | --- | --- |
| Sign in / profile | `POST /api/auth` | `profiles`, `app_roles`, `app_settings`, `vip_grant_notices` |
| Nearby grid & map | `POST /api/nearby` | `profiles` via `get_nearby_users()` |
| Status bar counters | `POST /api/spin/state` | `spin_credits` |
| Wheel | `POST /api/spin`, `/api/spin/purchase` | `spin_credits`, `spin_intents`, `spin_awards` |
| Flying messages | `/api/messages*` | `flying_messages`, `flying_message_intents` |
| Map activities | `/api/map/*` | `map_party_posts`, `map_cruising_spots`, reports |
| Admin | `/api/admin/*`, `/api/roles`, `/api/settings` | `app_roles`, `app_settings`, `profiles`, `spin_*` |

---

## 11. Admin panel

Being an admin means `app_roles.role = 'admin'` for your Telegram username; the
Worker re-checks that on **every** admin request, so a stale client cannot act
after a role is removed. The owner is always admin and cannot be demoted.

The gear button in the header (visible only to admins) opens the Admin Menu.
Each action posts `initData`, and the Worker answers `401` for an unverified
session or `403` for a non-admin.

| Item | Route | Writes |
| --- | --- | --- |
| Admin / VIP list | `POST /api/roles` (`action: list\|add\|remove`) | `app_roles` (+ `vip_grant_notices`, pinned channel notice) |
| Payment review (read-only) | `POST /api/admin/payments` | — |
| Flying message price | `POST /api/admin/flying-message-price` | `app_settings.flying_message_price` |
| Party posting price | `POST /api/admin/map-party-price` | `app_settings.map_party_post_price_<instance>` |
| Gift tickets | `POST /api/admin/spins` | `spin_credits`, `spin_giveaways`, `raffle_tickets` |
| Gift update info | `POST /api/reset-all` | `profiles.dob`, `profile_update_offer_at` |
| App settings (channel / chat / notify) | `POST /api/admin/settings` | `app_settings` |
| Admin edit (per user) | `POST /api/admin/profile` | `profiles` |
| Reset profile (per user) | `POST /api/reset-profile` | `profiles.dob`, `profile_update_offer_at` |
| Map activity reports | `POST /api/admin/map-activity-reports` | `map_activity_reports`, `map_activity_moderation_events` |
| Global VIP | `POST /api/global-vip` | `app_settings.global_vip_until` |

### Gift tickets specifics

Two inputs share one row: **tickets to give** (1–1000 per user) and **users**
(0 or empty meaning every eligible user). There is no expiry choice — tickets
never expire — and no login-window choice. Eligibility is: the account existed
before the giveaway. The Worker records `reference_at` and the database refuses
any granted ticket for an account whose `profiles.created_at` is after it. The
response reports `credited` and `skipped`.

The gift is posted in the notify channel with the channel link and pinned there,
and echoed in the app feed and every announcement destination.

### Grant notifications and pinning

VIP grant, profile reset and ticket giveaway all post to the notify channel and
pin the message there. The response carries:

```json
{
  "delivered": true,
  "pinned": false,
  "channel": "@WhosNearby",
  "messageId": 1234,
  "pinError": "The bot could not pin the message (it needs pin rights in that channel)."
}
```

A pin failure is reported, never fatal: the entitlement is already stored and
the message is already visible. To fix it, give the bot administrator rights
with *Pin messages* in that channel.

### App settings validation

The channel link and chat button target must be an `https://t.me/…` link; the
notify channel must be `@name` or a `-100…` chat id. An empty value is refused.
Each field saves independently and takes effect on the next read; no redeploy is
needed.

Admin routes are rate limited per IP and, where the action is per-target, per
user (`/api/admin/spins` is 5/min). A `429` includes `retry-after`.

---

## 12. The Telegram bot and shared credentials

### What the bot does

Two instances run on the same Worker:

| Instance | Bot | Display name | Profile mode | Data scope |
| --- | --- | --- | --- | --- |
| `botA` | `@HKMODate_bot` | HKMO Date | `hkmodate` | `botA` |
| `botB` | `@WhosNearby_bot` | Who's Nearby | `nearby` | `botB` |

Each instance has its own token binding (`HKMODATE_BOT_TOKEN`,
`WHOSNEARBY_BOT_TOKEN`, with legacy `BOT_A_TOKEN` / `BOT_B_TOKEN` fallbacks) and
its own data scope. Additional instances can be provisioned through
`APP_INSTANCE_REGISTRY_JSON` plus per-instance `APP_BOT_TOKEN_<ID>` secrets and
an `app_instance_registry` row; an unknown or disabled id fails closed.

The bot is webhook-only. It does not poll and has no admin command menu.

| Command | Who | What it does |
| --- | --- | --- |
| `/start` | anyone | Replies with a button that opens the Mini App (`https://t.me/<bot>?startapp`) |
| `/button` | admins only | Same, for re-sharing the launcher |

Commands are rate limited (10/min for `/start`, 3/min for `/button`, per
sender). Both replies are best-effort: a failed reply still answers `200 OK`,
because a non-2xx would make Telegram replay the update.

Everything else the bot sends is application-triggered: VIP grants, profile
resets, ticket giveaways (posted and pinned in the notify channel), flying
messages, and refund updates.

Webhook: `https://whosnearbybot.mileschan852.workers.dev/api/webhook/botB`
(`/api/webhook/botA` for HKMO Date). `TELEGRAM_WEBHOOK_SECRET` must match the
registered `secret_token` exactly; the Worker compares it timing-safe and
returns `403` otherwise.

### Credential model

One account-level credential per provider, reused across every Miles project.
No application holds its own copy and no repository contains a value.

| Provider | Credential | Scope | Used here for |
| --- | --- | --- | --- |
| GitHub | `GITHUB_TOKEN` (classic PAT) | account, all repos | push, Pages deploy |
| Supabase | `SUPABASE_ACCESS_TOKEN` (org token) | org, management API | migrations |
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` | project `uslxmetypzqnuutbgbkl` | Worker runtime |
| Cloudflare | `CLOUDFLARE_API_TOKEN` | account | Worker deploy |
| Telegram | `HKMODATE_BOT_TOKEN`, `WHOSNEARBY_BOT_TOKEN` | one bot each | Bot API, webhook |

**This repository holds no credential at all.** It reads no secret env var; the
Worker base URL is a reviewed code constant. Anything in `public/` or `src/` is
public, and the Pages deploy uses the workflow's own `GITHUB_TOKEN`.

A full history scan on 2026-12-09 found no hardcoded secret in any of the three
repositories and no tracked `.env`. The names were normalised then:
`SUPABASE_SERVICE_KEY` is the only Supabase server-key name the code reads.

There is **no Vercel credential** in this project. The Vercel mirror project was
deleted on 2026-12-10; GitHub Pages is the only host.

---

## 13. Runbook

### Deploy the GUI

```bash
git checkout main && git pull --ff-only
npm ci && npm run lint && npm test && npm run build
git push gui-publish main
```

Verify the deployed bundle changed:

```bash
curl -s https://mileschan852.github.io/WhosNearbyBot/ | grep -o 'assets/index-[^"]*\.js'
```

### Deploy the Worker (backend repository)

```bash
cd dating-app-backend
npm test
node --check worker.js
npx wrangler deploy --token "$SECRET_CLOUDFLARE_COM_PASSWORD"
curl -s https://whosnearbybot.mileschan852.workers.dev/api/health
```

### Apply a Supabase migration

Migrations are numbered SQL files. Apply in numeric order and **never** replay an
applied one.

```bash
psql "$DATABASE_URL" -c 'select version, name, applied_at from schema_migrations order by version;'
```

Through the Management API a migration is one POST to
`/v1/projects/<ref>/database/query` with `{"query": "<sql>"}`. Each file is
wrapped in `begin; … commit;`. To rehearse, replace the trailing `commit;` with
`rollback;`. Every migration ends with `notify pgrst, 'reload schema';`.

### Verify a change is live

1. **Health:** `curl .../api/health` returns `ok: true`.
2. **Bundle:** the deployed `index.html` references the new asset hash.
3. **Behaviour:** open the Mini App from the bot, pull to refresh, check the screen.
4. **Settings:** `curl '.../api/settings?bot=botB'` returns the three destinations.

### Roll back

- **GUI** — `git revert --no-edit <sha> && git push gui-publish main`.
- **Worker** — `npx wrangler rollback`.
- **Database** — migrations are forward-only; write a new reversing migration.

### Routine checks

| Cadence | Check |
| --- | --- |
| After every deploy | `/api/health`, bundle hash, one screen in the app |
| Weekly | `gh run list` for failed workflows; `wrangler tail` for 5xx bursts |
| Monthly | Supabase disk and slow queries; confirm `schema_migrations` matches the repo |
| On any admin change | Re-check that grant notices still pin |

---

## 14. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| "Open Who's Nearby from Telegram to continue." | `initData` is empty: the page is open outside Telegram, or the bot has no Mini App URL |
| Blank grid with no error | Location permission refused, or `dob` missing. Both are explicit screens |
| Admin menu missing | The caller's role is not `admin` in `app_roles` |
| Payments say "access is still updating" | The payment webhook has not arrived; refresh, the grant is idempotent |
| Pushed and the guard refused it | Wrong repository/branch, or not explicitly `gui-publish main` |
| Browser tests all skip | Install Chromium or set `CHROMIUM_PATH` |
| Build fails on `tsc -b` | Node must be 20.19+ |
| Pages deploy succeeded but assets 404 | Re-run the workflow with `workflow_dispatch`; GitHub's Pages API occasionally fails to resolve the artefact it just uploaded |
| Every request fails | `POST /api/auth` is the canary: a `400` means the Worker is up, `5xx` means it is failing |
| Sign-in says "Telegram sign-in could not be verified" | Wrong bot for the `bot` field, stale `auth_date`, or a token mismatch |
| Admin actions return 403 | No `admin` row in `app_roles`, or it was just removed |
| Grant posted but not pinned | The bot is not an administrator with *Pin messages* |
| Ticket giveaway says "0 users received" | Reference instant is now and every account was created after it; check the DB clock |
| `notify pgrst: schema cache` errors after a migration | `NOTIFY pgrst, 'reload schema';` again, or restart PostgREST |

---

## 15. Security

- Credentials belong in Cloudflare Worker secrets or the accounts secret store,
  never in `public/`, `src/`, `config.json`, or a commit.
- The GUI has no credential at all; this is deliberate and must stay true.
- `TELEGRAM_WEBHOOK_SECRET` is compared timing-safe; never log it.
- Auth diagnostics use fixed structured fields and never log Telegram photos or
  other profile values.
- Treat any credential found in a public bundle or commit as compromised and
  rotate it at the provider; deleting a branch does not revoke it.
- The Supabase `service_role` key bypasses RLS. It belongs in the Worker secret
  only.
- Report a vulnerability privately to the repository owner; do not open a public
  issue with exploit details.

---

## 16. Optimisation backlog

Concrete improvements, each pointing at code that exists.

**P1 — correctness and money**

1. `App.tsx` is ~7,600 lines in one component. Extract in the order the file is
   already organised: admin menu, profile card, filter panel, then a
   `useSession()` hook. Measure: `wc -l src/App.tsx` under 3,000.
2. Client-side filtering over the whole nearby set. Push the enabled filter into
   `get_nearby_users` as parameters; keep the client pass for rendering.
3. Giveaway eligibility is enforced twice and the second copy (a trigger) is
   load-bearing. Add an integration test that inserts a granted ticket for a
   profile created after `reference_at` and asserts the trigger raises.
4. Settings reads happen on every sign-in and every grant. Memoise per
   `(env, instance)` for the isolate lifetime, accepting ~60 s of staleness.

**P2 — performance**

5. The status bar re-renders on every `uiClock` tick. Compute the online count in
   a `useMemo` keyed on `discoveryProfiles` only.
6. `NearbyMapModule` is a separate chunk but imported at module scope, so it is
   fetched on first paint. `React.lazy` it behind `view === 'map'`.
7. Marker clustering rebuilds on every poll. Diff by `id` and only add/remove
   changed markers.

**P3 — developer experience**

8. Several contract tests regex `App.tsx`. Replace each with a render assertion
   as components are extracted.
9. Styling is inline everywhere. Introduce CSS custom properties for the palette;
   leave layout inline.
10. The startup budget is documented but not enforced. Fail CI when TTI grows
    more than 20% over baseline.

**Deliberately not doing:** a state library, server-side rendering, replacing
Leaflet.

---

## 17. Mobile startup baseline

Measured 2026-10-16 against the workspace production build and the published
GitHub Pages routes. This is a repeatable mobile-Chromium emulation, not a
physical Telegram client test (no Android emulator or iOS simulator is
available in the build environment).

Each run used a fresh Chromium profile, disabled cache, a 402 × 874 viewport at
DSF 2, 4× CPU throttling, and a 400 ms RTT / 500 Kbps down profile. The Telegram
SDK was mocked and Worker calls carried 400 ms latency.

| Configuration | App mounted | First paint | First visible tile | Wallet JS request |
| --- | ---: | ---: | ---: | ---: |
| Who's Nearby (`nearby`) | 3.70 s | 0.99 s | **5.04 s** | 6.62 s (done 8.95 s) |
| HKMO Date | 3.56 s | 0.91 s | **5.09 s** | 6.80 s (done 9.15 s) |

Published Pages, same day: Who's Nearby tile at **5.40 s**, HKMO shell at
**6.05 s** — about 2.20 s (29%) and 1.89 s (24%) earlier than the preceding live
baseline. No admin, map or profile-setup chunk is requested on the initial path;
the wallet chunk begins after the grid is usable.

Run it yourself:

```sh
npm run build
node scripts/benchmark-mobile-startup.mjs          # workspace build
node scripts/benchmark-mobile-startup.mjs --pages  # published routes
```

Physical Telegram Android/iOS startup remains unverified.

---

## 18. History

- **2026-12-10** — documentation consolidated into this file; Vercel mirror and
  its environment variables removed; GitHub Pages is the only host.
- **2026-12-09** — owner-requested release: online count replaces stars-spent and
  total users in the status bar; ticket giver with a recipient box (0 = all, no
  expiry, SQL cutoff excluding later accounts); admin-editable channel/chat/notify;
  single "Slut(off)" role button; bot post + pin notice on VIP/gift/reset.
  Migration 061 applied. 249 GUI tests, 197 backend tests.
- **2026-11-24** — Known and Karma released (migration 051, Worker `19987bb`,
  GUI `b6f4ae5`).
- **2026-11-23** — worker release `1ff94ab` removed the retired gender-change
  endpoints; migration 049 applied and recorded.
- **2026-11-20** — production audit: map refresh stale-callback fix, HKMO TonFlip
  URL correction, bundle 506.27 kB above Vite's advisory threshold (deferred),
  daily swipe/config-defined fields/analytics identified as not shipped.
- **2026-11-11** — spin wheel replaced the monthly raffle; admin gifting reworked.
