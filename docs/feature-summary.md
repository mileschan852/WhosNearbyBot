# Who's Nearby feature guide

This guide summarizes the app features and the Supabase-backed admin/VIP update.

> **Screenshot note:** Images below are illustrative UI screens rendered with fictional sample data. They are not captures of signed-in production sessions and contain no real user or admin details.

For a paginated visual version, see [feature-summary.html](feature-summary.html) or the downloadable [PDF](feature-summary.pdf).

## 1. Nearby grid

Browse nearby profiles in a card grid. Cards show derived age, rounded distance, activity, and interests; exact coordinates are not shown.

![Illustrative nearby profile grid](screenshots/nearby-grid.png)

## 2. Map view

Switch to an approximate map view to browse nearby profiles without exposing exact locations.

![Illustrative approximate map of nearby profiles](screenshots/map-view.png)

## 3. Map parties and cruising spots

Map users can host a time-limited party or suggest a cruising spot. Party details
are shown only to eligible matching viewers; the host's posting fee is separate
from any join cost shown in the details. A suggested spot becomes permanent
after distinct confirmations and otherwise expires.

![Illustrative map with nearby profiles and activity markers](screenshots/map-view.png)

## 4. Profile cards and Telegram chat

Review profile details and open a person's Telegram chat from their profile.

![Illustrative profile card and Telegram chat action](screenshots/profile-chat.png)

## 5. Interest signals

Send an interest signal from a profile card. Each viewer can send one to the
same recipient every 24 hours; the recipient sees an indicator and receives a
bot notification.

![Illustrative profile card with an interest action](screenshots/profile-chat.png)

## 6. Preference filters

Refine discovery with preferences such as role, safety, playstyle, group size, and location. Paid filter access is available through an eligible subscription or VIP status.

![Illustrative preference filter settings](screenshots/preference-filters.png)

## 7. Privacy and age controls

Eligible accounts can hide age or use invisible mode. Invisible users stay hidden from Map, while still being able to view other users there. The 18+ gate is enforced on the server; nearby results use derived ages and rounded distances.

![Illustrative privacy and age settings](screenshots/privacy-controls.png)

## 8. Telegram Stars purchases

Optional entitlements use Telegram Stars invoices. The Worker validates payment updates and records each charge idempotently. Check the live app menu for current prices.

![Illustrative Telegram Stars purchase options](screenshots/stars-purchases.png)

## 9. Wheel of Fortune

The star menu keeps its three external actions and its ticket slot; that slot is now a spin wheel rather than a raffle ticket. One spin costs 100 Telegram Stars or 1 TON and requires a Telegram username. The wheel rolls four prizes in three durations (VIP, name hiding, filter unlock and invisible mode, at 30, 7 and 1 days), and the odds are enforced in the database, not the browser. They are not printed in the app, so the disc shows the prize names without a chance list. Every win is announced with a flying message and in the linked chat. Admins gift spins from a dialog with two fields: how many spins (between 1 and 1000) and how many recipients, entered on the same line, where 0 means every eligible account. Gifts never expire. Eligibility is enforced in SQL: an account created after the giveaway's reference time cannot receive one, even if a client tries to write the row directly. The gift is announced in the app and in every linked chat, and the announcement names the recipient slice so people who did not receive it know why.

![Illustrative wheel of fortune prize list](screenshots/monthly-raffle.png)

## 10. Status bar

A thin read-only strip sits directly under the header with three counters on the left and the caller's own membership tier on the right:

- **🎟 Tickets** — spendable spins, the same number the wheel shows.
- **🟢 Online** — how many profiles are showing the green dot in the caller's grid right now, i.e. seen within the last 15 minutes. It replaced the total nearby count, which said nothing about who is actually around.
- **💎 Gram** — the connected wallet's live on-chain balance, rounded to two decimals, read from the public TonAPI account endpoint once a wallet is connected. With no wallet it shows a dash rather than a zero.
- **Tier badge** — `VIP` (admin reads as VIP, since admin unlocks exactly the VIP set), `Unlocked` for a paid or filter-subscribed account, otherwise `Free`.

There is no Stars-spent tile: it described money already gone, not anything the caller could act on.

## 11. Flying messages

Short community messages animate across the app. Wheel wins are announced as flying messages, so every client sees them without opening the wheel.

![Illustrative flying message](screenshots/flying-messages.png)

## 12. Admin and VIP management

Managed roles are stored in Supabase `public.app_roles`. The admin menu reads the list from the Worker; authenticated admin changes persist across sessions. The owner remains protected, and VIP does not grant admin access.

![Illustrative Supabase-backed admin and VIP list](screenshots/admin-vip-management.png)

Admin and VIP roles are validated and managed by the private backend; the
public GUI does not store role credentials or grant server access.
