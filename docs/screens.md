# Screens

Every user-visible surface in the Mini App, in the order a new user meets them.
Each row names the code that renders it so the doc stays checkable against the
source. The admin menu has its own page: [admin-panel.md](admin-panel.md).

---

## The launch path

| # | Screen | When it shows | Code |
| --- | --- | --- | --- |
| 1 | **Loading** | `config.json` is being fetched and validated | `src/main.tsx`, `src/App.tsx` (`loading`) |
| 2 | **Open from Telegram** | `Telegram.WebApp.initData` is empty (page opened outside the app) | `src/App.tsx` (`accessDenied` / underage gate) |
| 3 | **Location required** | Location permission not granted; nothing else renders | `screen-location-required`, `button-location-retry` test ids |
| 4 | **Profile completion** | `dob` missing, or an admin reset flagged the profile | `src/modules/profile-completion/` |
| 5 | **Discovery** | Everything else | the shell in `src/App.tsx` |

The under-18 gate is a hard stop: it is enforced server-side on the profile and
the client only renders the block screen (`underageMessage`).

---

## Discovery shell

A fixed header (label, language globe, admin gear for admins) and a status bar
sit above one of three discovery views; a five-slot bottom navigation sits
below.

### Status bar

Read-only, directly under the header: 🎟 tickets, 🟢 online, 💎 Gram balance,
and the tier badge on the right. See
[feature-summary.md §10](feature-summary.md). There are no buttons in it.

### Grid (`view === 'grid'`)

Card grid of nearby people. Each card shows derived age, rounded distance,
activity and interests, plus a green **online** dot when the profile was seen
within 15 minutes. Exact coordinates are never sent to the client.

- Module: `src/modules/nearby-grid/NearbyGridModule.tsx`
- Online window: `last_seen` ≤ 15 minutes, computed in `src/utils/status-bar.ts`

### Daily swipe (`view === 'swipe'`)

One card at a time over the same nearby pool. Requires a profile photo
(`dailySwipePhotoRequired`) and remembers its position for the day in
`src/utils/daily-swipe-session.js`.

- Module: `src/modules/nearby-grid/DailySwipeModule.tsx`

### Map (`view === 'map'`)

Leaflet map with clustered profile markers plus party and cruising-spot pins.
Parties carry a host-set description; suggestions become permanent after enough
distinct confirmations, otherwise they expire. Invisible users are hidden from
the map but can still see it.

- Module: `src/modules/map/NearbyMapModule.tsx`, copy in `map-activity-copy.ts`
- Note field: `notePlaceholder` (translated in six languages)

### Bottom navigation

Five slots, each toggleable by module config: grid, swipe, chat (opens the
configured chat URL), wallet, map. The active tab is underlined; the grid tile
turns red when discovery has no visible results.

- Module: `src/modules/navigation/BottomNavigationModule.tsx`

---

## Profile and person views

| Surface | What it does | Code |
| --- | --- | --- |
| **Profile form** | Birth date, identity, measurements, preferences, mode (browsing / online / meet-up). Section order and identity lock come from `config.json`. | `profile-completion/ProfileCompletionModule.tsx` |
| **Profile card** | Full details of one person, with actions: open Telegram chat, send an interest, mark Known, private note. | `src/App.tsx` |
| **Private note** | A note only the caller can see, stored in the browser under `whos_nearby_private_note_<viewerId>_<targetId>`; it never leaves the device. | `button-private-note`, `src/utils/private-note-key.js` |
| **Known** | One-time "we have met" request with karma. Dialogs cover yes/no, recommend / not recommend, retry and blocking. | `known-request-*` test ids |

---

## Paid and reward surfaces

| Surface | What it does | Code |
| --- | --- | --- |
| **Star menu / wheel** | Fixed wheel entry plus up to three configured external app actions. A spin costs 100 Stars or 1 TON. | `src/modules/star-menu/StarMenuWheelModule.tsx` |
| **Payment review** | Shows a Stars or TON payment awaiting confirmation and polls until the grant lands. | `src/components/PaymentReviewPanel.tsx` |
| **Wallet** | TON Connect wallet. Its live Gram balance appears in the status bar. | `src/modules/wallet/WalletConnectModule.tsx` |
| **Filter paywall** | Paid filters unlock via subscription, VIP, or a wheel prize. | `src/utils/access-entitlements.js`, `filterSubPrompt` |
| **Privacy controls** | Hide age or go invisible, each with an expiry; both are paid. | `hideAgePrompt`, `invisiblePrompt`, `invisibility-expiry.js` |

Every entitlement above is decided by the Worker and only rendered here. The
client never grants access to itself.

---

## Community surfaces

| Surface | What it does | Code |
| --- | --- | --- |
| **Flying messages** | Short paid messages that scroll across every screen. Wheel wins are announced this way too. | `src/modules/flying-message/` |
| **Language picker** | English, 简体中文, 繁體中文, 日本語, 한국어, Русский. A manual choice is stored and outranks the Telegram locale. | `button-language`, `menu-language` |
| **Help overlay** | Per-screen explainer opened by the help button. | `screen-help-overlay` |

---

## Admin surface

The gear in the header opens the Admin Menu. It is visible only to admins and
every action is re-authorized by the Worker. The full item list, routes and
tables are in [admin-panel.md](admin-panel.md); the short version:

- Admin / VIP list (add, remove, set VIP duration)
- Payment review
- Flying-message price, party-posting price
- Gift tickets (spins) — amount + recipient count on one line, 0 = all
- Gift update info (ask everyone for a birth date again)
- App settings — channel link, chat button target, notify channel
- Per-user: edit profile, reset profile, map-activity reports
- Global VIP toggle

---

## Screen states worth knowing

| State | Where | Meaning |
| --- | --- | --- |
| `vipExpired` / `expires` | profile, wheel | A paid entitlement lapsed; the tile shows the expiry. |
| `subscribedUntil` | filter | Active filter subscription with an end date. |
| `paymentProcessing` / `paymentCancelled` | payment review | The webhook has not landed, or the invoice was closed. |
| `errorSaving` / `roleUpdateFailed` / `resetFailed` | admin | An admin write failed; the message is the Worker's, not invented. |
| `ageHidden` / `ageShown` | profile card | Whether the paid age hide is active for that profile. |
| `ownerImmutable` | admin VIP list | The owner cannot be demoted. |
