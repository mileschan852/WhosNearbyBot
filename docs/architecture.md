# Architecture

How the Who's Nearby GUI is put together, and where its trust boundaries are.

---

## The three repositories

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

The GUI holds **no service credential**. Every read and write that needs one
goes through the Worker, which authenticates the caller from
`Telegram.WebApp.initData` before touching Supabase with its service-role key.

HKMODate does not contain a second copy of the React app. It is a launch page
plus its own `config.json`, and it loads the build published by this repository.
Shared interface changes are therefore made **here**, once.

---

## Startup sequence

1. `index.html` starts fetching `./config.json` during HTML parsing and loads
   `telegram-web-app.js` deferred (never blocking first paint).
2. `main.tsx` awaits that fetch, validates the config (`src/config/entries.ts`),
   and resolves which entry to render from the Telegram start parameter, then a
   query parameter, then `defaultEntryId`.
3. `App.tsx` reads `Telegram.WebApp.initData`. Without it the app shows the
   "open from Telegram" screen and stops.
4. `POST /api/auth` verifies the initData signature server-side, upserts the
   profile, and returns the caller's own profile, role, global VIP expiry,
   pending reward notices, `telegramPremium`, and **the admin-editable
   destinations**.
5. The app requests location, saves it, then loads `/api/nearby`, `/api/spin/state`
   and the rest of the screen data.
6. A 12-second watchdog in `index.html` replaces the loading screen with an
   explicit error if the bundle never mounts.

---

## Frontend structure

`App.tsx` is a single large component: it owns session state, the screens, the
filters, the admin dialogs and the modals. Everything pure lives in
`src/utils/*.js` so it can be tested without React.

Presentation is split into `src/modules/`:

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

---

## State and data flow

- **Session** — `currentUser`, `isAdmin`, `isVip`, `vipExpiry`,
  `globalVipUntil`, `filterSubUntil`. Set from `/api/auth` and refreshed on
  relevant actions.
- **Discovery** — `users` from `/api/nearby`, then filtered client-side through
  `checkFilterPass` and the visibility helpers.
- **Derived** — `onlineUserCount` (profiles seen in the last 15 minutes),
  `statusTier` (admin/VIP → unlocked → free), `effectiveDestinations` (stored
  settings, falling back to the entry config).
- **Persistence** — filter preferences and language live in `localStorage` under
  namespaced keys; the user id is cached so a returning user paints instantly.

The server is the only authority for entitlements. `src/utils/access-entitlements.js`
computes what the UI *shows*; the Worker independently decides what is *allowed*.

---

## Filter semantics

`src/utils/preference-filters.js` is shared by the filter panel, the profile
card pills and the map. Two rules matter:

- A profile whose own role is **Versatile** matches every role filter, because
  it will play either part.
- **VT/VB** mean "Top or Versatile" / "Bottom or Versatile".

The role filter has no separate "Off" value. The unfiltered state *is* the Slut
role, so the single role button reads **Slut(off)** when no filter is applied,
and cycling past Side clears the filter. `matchesRoleFilter` still accepts
`null`, `''` and legacy `'Off'` values so stored preferences from older clients
keep working.

---

## Trust boundaries

| Boundary | Rule |
| --- | --- |
| Browser → Worker | Every state-changing call carries `initData`; the Worker verifies the HMAC before reading the body's intent. |
| Worker → Supabase | Service-role key, server-side only. Contains SECURITY DEFINER functions that enforce product rules (spin odds, giveaway eligibility) in SQL. |
| Browser → Telegram | Only `openTelegramLink` / `openInvoice` / `openLink`. The GUI never calls the Bot API. |
| Public files | `public/config.json` and everything in `src/` is visible to every user. No secrets, no prices, no rules. |

Anything a client could lie about must be re-checked server-side. Two examples
that follow this rule: a spin's prize is chosen in SQL, and a giveaway's
eligibility is enforced by a database trigger, not by the button that started it.

---

## Rendering and performance

- The map and the swipe deck are **lazy-loaded** so the grid paints first.
- `index.html` starts the config fetch before the bundle parses, removing one
  round trip from first paint.
- The app is one bundle plus code-split map/wallet/profile chunks; there is no
  server-side rendering because the Mini App is always a logged-in SPA.
- `scripts/benchmark-mobile-startup.mjs` and `docs/mobile-startup-baseline.md`
  record the startup budget.

---

## Shared build artefacts

`npm run build` ends with `scripts/create-shared-gui.mjs`, which writes a build
version and the loader artefacts HKMODate consumes. `scripts/check-hkmodate-loader.mjs`
and the tests in `test/hkmodate-published-assets.test.mjs` guard that contract,
so a shared-build change cannot silently break the HKMO Date shell.
