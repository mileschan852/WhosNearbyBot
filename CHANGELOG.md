# Changelog

All notable changes to the Who's Nearby GUI. Newest first.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions are `MAJOR.MINOR.PATCH` and the GUI has no public API contract, so
minor versions may include UI behaviour changes.

---

## [Unreleased]

### Removed

- **The Vercel deployment.** The `whosnearbybot` Vercel project was a second
  copy of the same static build: it served the identical bundle from a second
  host, carried no environment variables, and was never the URL Telegram or
  HKMO Date launches. `vercel.json` is deleted, the project is deleted, and
  GitHub Pages is the only deployment. README, the runbook and the credential
  model no longer describe a mirror.

### Changed

- Status bar order is now **online → tickets → Gram**, ahead of the tier badge.
  It was tickets → online → Gram. Only the tile order changed; values, labels and
  styling are untouched.

### Performance

- `fetchUsersData` keeps one in-flight `/api/nearby` per payload shape. Start-up,
  the following precise-location fix, a visibility change, a wheel win and the
  invisibility-expiry restore all asked for a refresh in the same tick, and each
  fired its own request: the same payload was fetched 2–4 times per launch.
- The flying-message feed poll moved from 2s to 5s. The route returns only
  messages from the last 12 seconds, so the tighter loop re-read the same rows;
  5s removes 60% of that steady-state traffic with no visible difference.
- `localStorage` was not a safe place for the shared renewal claim: two tabs
  could both read their own stale `null` and both emit. The claim's
  check-and-set now runs inside one IndexedDB read-write transaction, which is
  serialised by the browser and sees committed writes, with a fail-closed
  fallback. This fixed duplicate conversion events in production, not just a
  flaky test.

### Added

- `test/client-request-efficiency.test.mjs` pins the request-efficiency work.
- `test/analytics-renewal-dedup.browser.test.mjs` covers the IndexedDB claim.

---

## [1.5.0] — 2026-12-09

Credential audit and documentation standardisation. No product behaviour change:
the shipped UI is byte-identical in intent to 1.4.0.

### Security (audit result)

- **No hardcoded secret found.** `src/`, `public/`, `scripts/`, the CI
  workflows and every commit reachable from any ref were scanned for GitHub
  PATs, Telegram bot tokens, Supabase keys, JWTs, `sk-` keys and private keys:
  zero hits. No tracked `.env` file. Nothing to rotate and no history to rewrite.
- The GUI reads **no** provider credential. The Worker URL stays a reviewed
  code constant (`PAYMENT_WORKER_URL`).

### Changed

- `.env.example` rewritten to list **exactly** what the code reads. Added the
  four deploy-script variables (`PAGES_URL`, `GITHUB_REPOSITORY`, `GITHUB_REF`,
  `GITHUB_STEP_SUMMARY`) and `CI`.
- **`WHOS_NEARBY_GUI_REPO_PATH` removed from this repo's `.env.example`** — this
  repository does not read it. It belongs to `dating-app-backend`'s tests and is
  documented there.
- `package.json` version `1.4.0 → 1.5.0`; added the missing `keywords` field
  (it was the only unfilled metadata field; name, description, author, license,
  repository, homepage, bugs and engines were already present).

### Documentation

- New [`docs/screens.md`](docs/screens.md): every screen, the admin menu entry
  points, and the notable screen states, each mapped to its source file.
- New [`docs/shared-credentials.md`](docs/shared-credentials.md): the
  credential model, where each value lives, the standardisation performed, and
  rotation.
- README: corrected the Pages workflow name (`deploy.yml`, not
  `deploy-pages.yml`), rewrote the environment-variable table, added a runbook
  and a test summary, and linked the new pages.
- `docs/feature-summary.md`: the status bar section still documented the removed
  **Stars spent** tile and the old three-dropdown spin gift; both corrected to
  the shipped behaviour (online count; amount + recipient count, 0 = all).

---

## [1.4.0] — 2026-12-08

Six requested changes, plus documentation to the same standard as the
WolfKeep and MilesHighClub repositories.

### Removed

- **"Stars spent" from the status bar.** The tile never told anyone anything
  useful: it counted money already gone. `formatStarsSpent` and the
  `starHint` tooltip are gone with it, and `/api/spin/state` no longer calls the
  ledger RPC. (`src/modules/status-bar/StatusBarModule.tsx`,
  `src/utils/status-bar.ts`, `src/App.tsx`)
- **The total nearby count in the header** (`Who's Nearby (N)`). Replaced by the
  online count in the status bar. (`src/App.tsx`)
- **The separate "Off" role filter button.** The unfiltered state *is* the Slut
  role, so it was the same control twice. (`src/utils/preference-filters.js`,
  `src/App.tsx`)
- **The expiry choice in the ticket giveaway dialog**, and the login-window
  choice with it. Tickets never expire.

### Added

- **Online count in the status bar** — how many profiles are showing the green
  dot right now, i.e. seen in the last 15 minutes. Shared helper
  `countOnlineUsers` so the bar and the grid cannot disagree.
  (`src/utils/status-bar.ts`)
- **`Slut(off)` label** for the role filter when no role is applied; cycling past
  Side clears the filter. Legacy `'Off'` values in stored preferences still
  parse. (`src/App.tsx`)
- **Admin Menu → App settings**: editable channel link, bottom-nav chat target,
  and notify channel. Stored in `app_settings`, seeded with the previously
  hardcoded values, read through `GET /api/settings` and returned at sign-in.
  (`src/App.tsx`, `dating-app-backend/worker.js`)
- **Single-row ticket giveaway input**: tickets per user next to the recipient
  count, where 0 means everyone. (`src/App.tsx`)
- **Giveaway eligibility cutoff**: `spin_giveaways.reference_at` records the
  moment of the giveaway; accounts created after it are excluded by the grant
  function **and** by a `before insert` trigger on `raffle_tickets`. The response
  reports `credited` and `skipped`, and the receipt shows both.
- **Pinned grant notices**: a VIP grant, profile reset or giveaway posts to the
  configured notify channel with the channel link and pins the message. A pin
  failure is reported as `notification.pinError` and never breaks the grant.
- **Tests**: `test/app-settings-ui.test.mjs` (6 assertions on the admin UI),
  `app-settings-worker.test.js` (10 tests for the settings routes, validation,
  grants and pins), extended `role-filter.test.mjs` and `status-bar.test.mjs`,
  and a rewritten `status-bar.browser.test.mjs`.
- **Documentation**: `README.md` rewritten; `docs/architecture.md`,
  `docs/data-model.md`, `docs/telegram-bot.md`, `docs/admin-panel.md`,
  `docs/runbook.md`, `docs/OPTIMISATION.md`, `CHANGELOG.md`, `HANDOFF.md`,
  `.env.example`.
- `package.json` now carries a real description, author, license, repository,
  homepage and Node engine range; `index.html` has a meta description.

### Changed

- Status bar order is tickets → online → Gram → tier. (Since reordered, see
  Unreleased.)
- The gift dialog is titled "Gift tickets" and sends `{chances, limit}`; it no
  longer sends `duration`, `audience` or `window`.
- `profile_status_bar` no longer computes `starsSpent` (signature unchanged, so a
  cached client keeps working).
- `grant_spins_to_all` has a new signature
  `(p_chances, p_limit, p_reference_at, p_instance, p_now)`; the 060 overload is
  dropped so a by-name RPC call is unambiguous.

### Fixed

- The role filter's cleared state and the Slut value were two different chips
  that did the same thing.
- A giveaway could previously include accounts that registered after the admin
  pressed the button, because eligibility was decided only by login recency.

---

## [1.3.0] — 2026-12-07

### Added

- Status bar under the header (Stars spent, tickets, Gram, tier).
- Admin spin gift with an audience slice (first N by most-recent login) and a
  login window.

---

## [1.2.0] — earlier

### Changed

- The monthly raffle was replaced by the wheel of fortune. `StarMenuWheelModule`
  keeps the rail and swaps the ticket item for a wheel.