# Changelog

All notable changes to the Who's Nearby GUI. Newest first.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions are `MAJOR.MINOR.PATCH` and the GUI has no public API contract, so
minor versions may include UI behaviour changes.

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

- **Online count in the status bar**, directly after the spins entry: how many
  profiles are showing the green dot right now, i.e. seen in the last 15
  minutes. Shared helper `countOnlineUsers` so the bar and the grid cannot
  disagree. (`src/utils/status-bar.ts`)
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

- Status bar order is now tickets → online → Gram → tier.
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
  keeps the rail and swaps the ticket item for the wheel.

---

## Unreleased

Nothing yet.
