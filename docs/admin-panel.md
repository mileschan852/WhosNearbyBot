# Admin panel

Everything an admin can do from inside the Mini App, with the route it calls and
the table it changes. Being an admin means `app_roles.role = 'admin'` for your
Telegram username; the Worker re-checks that on **every** admin request, so a
stale client cannot act after a role is removed.

The owner (`mileschan852`) is always admin and cannot be demoted.

---

## Opening it

The gear button in the header (visible only to admins) opens the Admin Menu. It
closes on an outside tap or after an action that navigates away.

Nothing in the menu is trusted client-side. Each action posts `initData`, and
the Worker answers `401` for an unverified session or `403` for a non-admin.

---

## The menu, item by item

### Admin / VIP list

Manage `app_roles`: add or remove an admin or VIP, and choose a VIP duration
(1 day / 1 week / 1 month / 1 year / no expiry).

- Route: `POST /api/roles` with `action: list | add | remove`
- Writes: `app_roles`
- A VIP grant also records a `vip_grant_notices` row so the user is congratulated
  at their next launch, and posts a **pinned** notice to the notify channel.

### Payment review

Read-only view over paid receipts and outstanding product intents. Charge IDs
are never returned in lookup results; they are only used server-side to match a
receipt.

- Route: `POST /api/admin/payments`

### Flying message price (`flying_message_price`)

Sets the price of a flying message for this instance.

- Route: `POST /api/admin/flying-message-price`
- Writes: `app_settings.flying_message_price` (or the instance-scoped key)

### Party posting price (`map_party_post_price_bot*`)

Sets the Stars price to post a party pin on the map.

- Route: `POST /api/admin/map-party-price`
- Writes: `app_settings.map_party_post_price_<instance>`

### Gift tickets

Gives every eligible user a number of spins.

- Route: `POST /api/admin/spins`
- Writes: `spin_credits`, `spin_giveaways`, `raffle_tickets` (source `granted`)

Two inputs share one row:

| Field | Meaning |
| --- | --- |
| **Tickets to give** | 1–1000 per user |
| **Users (0 = all)** | How many users, 0 or empty meaning every eligible user |

There is **no expiry choice** — tickets never expire — and no login-window
choice. Eligibility is: the account existed before the giveaway. The Worker
records `reference_at` and the database refuses any granted ticket for an
account whose `profiles.created_at` is after it (a `before insert` trigger).
The response reports `credited` and `skipped`, and the success alert shows both.

The gift is posted in the notify channel with the channel link and pinned there,
and echoed in the in-app feed and every announcement destination.

### Gift update info

Clears only `dob` for every user and sets `profile_update_offer_at`, so each
account is asked for its birth date again at its next launch. Photos, locations
and last-online data are untouched.

- Route: `POST /api/reset-all`
- Writes: `profiles.dob`, `profiles.profile_update_offer_at`,
  `profiles.profile_completion_skipped_after_reset`, `app_settings.force_reset_after`

### App settings — channel, chat, notify

The three destinations that used to be hardcoded. Each field saves
independently and takes effect on the next read; no redeploy is needed.

| Setting | Key | Value format | Consumers |
| --- | --- | --- | --- |
| Channel link | `channel_url_<instance>` | `https://t.me/<name>` | Grant notices, announcements |
| Chat button target | `chat_url_<instance>` | `https://t.me/<name>` | Bottom-nav chat button |
| Notify channel | `notify_channel_<instance>` | `@name` or `-100…` | Where grants are posted and pinned |

- Saves: `POST /api/admin/settings` with `{name, value}`
- Reads: `GET /api/settings?bot=<instance>` (public; these are public links)
- Writes: `app_settings`

Validation rejects anything that is not an `https://t.me/…` link for the first
two, and anything that is not `@name` or a `-100…` chat id for the notify
channel. An empty value is refused.

Because the notify channel is also where grants are pinned, changing it moves
the pin target too. Make sure the bot is an administrator there with *Pin
messages*, or grants will report `pinned: false`.

---

## Per-user admin tools

### Admin edit

From a profile card, an admin can edit another user's profile fields. Gender and
seeking are deliberately excluded, and so are the photo and saved location.

- Route: `POST /api/admin/profile` with `action: get | update`
- An admin cannot use it on their own account.

### Reset profile

Clears one user's `dob` and sets `profile_update_offer_at` so they are asked
again. Announced and pinned like a grant.

- Route: `POST /api/reset-profile`
- Writes: `profiles.dob`, `profiles.profile_update_offer_at`,
  `profiles.profile_completion_skipped_after_reset`

### Map activity reports

Reports against party pins and cruising spots, with review and moderation
actions.

- Route: `POST /api/admin/map-activity-reports`
- Writes: `map_activity_reports`, `map_activity_moderation_events`

### Global VIP

Makes every paid feature free for everyone until a chosen instant.

- Route: `POST /api/global-vip`
- Writes: `app_settings.global_vip_until`

---

## Grant notifications and pinning

VIP grant, profile reset, and ticket giveaway all post to the notify channel and
pin the message there.

The response carries `notification`:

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
the message is already visible.

---

## Rate limits

Admin routes are rate limited per IP and, where the action is per-target, per
user. Limits are deliberately low (`/api/admin/spins` is 5/min) because these
are all manual actions. A `429` includes `retry-after`.
