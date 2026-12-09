# Data model

The tables the GUI reads and writes, as they actually exist in the
**WhosNearby** Supabase project (`uslxmetypzqnuutbgbkl`, `ap-southeast-2`).
Captured from `information_schema` on 2026-12-08.

The GUI never talks to Supabase. Every table below is reached through the Worker
(`dating-app-backend`), which authenticates the caller first and uses its
service-role key. RLS is enabled on all of them; `anon` and `authenticated` have
no grants.

---

## The one table the GUI is centred on

### `profiles`

One row per Telegram account, keyed `tg_<telegram_id>`.

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | text (PK) | `tg_<telegram_id>` |
| `name` | text | Display name |
| `username` | text | Telegram username, lowercase, nullable |
| `avatar` | text | Profile image URL |
| `lat`, `lng` | double precision | Last saved location |
| `last_seen` | timestamptz | Drives the **online dot** (seen ≤ 15 min) |
| `gender` | text | `man` / `woman` / `non-binary` |
| `seeking` | text | `men` / `women` / `everyone` |
| `dob` | text | Date of birth; age is computed from it |
| `height`, `weight` | text | Free-form measurements |
| `role_pref` | text | `Top` / `VT` / `Versatile` / `VB` / `Bottom` / `Side` |
| `safety_pref` | text | `Safe` / `Raw` |
| `playstyle_pref` | text | `Clean` / `Party` / `Party✓` |
| `where_pref` | text | `Host` / `Travel` / `Anywhere` |
| `how_many_pref` | text | `1on1` / `group` / `DoesntMatter` |
| `non_man_mode` | text | HKMO Date mode selector |
| `is_underage` | boolean | Set when age is under 18; locks the account |
| `hide_age` + `hide_age_expiry` | boolean + timestamptz | Paid age hiding |
| `hide_name` + `hide_name_expiry` | boolean + timestamptz | Wheel prize |
| `grid_visible`, `map_visible` | boolean | Per-view visibility |
| `invisible_expiry` | timestamptz | Paid invisibility |
| `filter_sub_expiry` | timestamptz | Paid filter customisation |
| `edit_profile_pass`, `edit_profile_expiry` | boolean + timestamptz | Paid profile edit |
| `vip_expiry` | timestamptz | Personal VIP |
| `private_notes` | text | Caller's own note about this person |
| `karma` | integer | From Known reviews |
| `created_at` | timestamptz | **Registration instant — the giveaway cutoff uses this** |
| `profile_update_offer_at` | timestamptz | Set by an admin reset; prompts a fresh DOB |
| `profile_completion_skipped_after_reset` | boolean | Reset bookkeeping |
| `updated_at` | timestamptz | Last write |

> `created_at` matters beyond bookkeeping: a ticket giveaway records a reference
> instant and only accounts whose `created_at` is **at or before** it are
> eligible. Accounts created later are excluded by a database trigger, not just
> by the Worker.

---

## Settings

### `app_settings`

Key/value store, `key` is the primary key.

| Key | Value | Read by |
| --- | --- | --- |
| `global_vip_until` | epoch-ms string | Everyone: while > now, every paid feature is unlocked |
| `force_reset_after` | epoch-ms string | Bookkeeping for the last all-user reset |
| `flying_message_price` | integer string | Flying-message price |
| `map_party_post_price_botA` / `_botB` | integer string | Party-post price per instance |
| `channel_url_botA` / `_botB` | `https://t.me/…` | Grant notices, announcements |
| `chat_url_botA` / `_botB` | `https://t.me/…` | Bottom-nav chat button |
| `notify_channel_botA` / `_botB` | `@channel` or `-100…` | Where grants are posted and pinned |

Reads are public (clients need `global_vip_until` to render correctly); writes
go through the Worker's service-role key only.

### `app_roles`

Admin and VIP grants, keyed by username.

| Column | Type | Meaning |
| --- | --- | --- |
| `username` | text (PK) | Lowercase, no `@` |
| `role` | text | `admin` / `vip` |
| `expires_at` | timestamptz | NULL means permanent (VIP only) |
| `created_at` | timestamptz | When granted |

The owner (`mileschan852`) is immutable and always admin.

### `app_instance_registry`

One row per bot instance the Worker serves.

| Column | Type | Meaning |
| --- | --- | --- |
| `instance_id` | text (PK) | `botA`, `botB`, or a provisioned id |
| `bot_username` | text | Telegram bot username |
| `display_name` | text | Shown in the app |
| `profile_mode` | text | `nearby` / `hkmodate` |
| `announcement_destinations` | jsonb | Array of `{key, chatId, threadId, pinRequired}` |
| `data_scope` | text | Must equal `instance_id` |
| `enabled` | boolean | Unknown or disabled ids fail closed |

---

## Spin wheel

### `spin_credits`

| Column | Type | Meaning |
| --- | --- | --- |
| `tg_id` | text (PK) | Telegram id without `tg_` |
| `chances` | integer | Spendable tickets |
| `expires_at` | timestamptz | NULL = no expiry (all current gifts) |
| `updated_at` | timestamptz | |

### `spin_intents`

Purchase intents for a spin: `id`, `tg_id`, `audience_bot`, `rail`
(`stars` / `ton`), `amount`, `status`, `telegram_payment_charge_id`, `tx_hash`,
timestamps.

### `spin_awards`

One row per spin result: `tg_id`, `username`, `prize_key`
(`vip` / `hide_name` / `filter` / `invisible`), `duration_days`, `expires_at`.

### `spin_giveaways`

Created by migration 061. One row per admin giveaway.

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | uuid (PK) | |
| `instance_id` | text | Which app the gift ran in |
| `tickets` | integer | Tickets per recipient |
| `recipients` | integer | How many were actually credited |
| `reference_at` | timestamptz | **Eligibility cutoff** |
| `created_by` | text | Admin |
| `created_at` | timestamptz | |

### `raffle_tickets`

Historically the paid-raffle ledger. It is now also the giveaway ledger:

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | uuid (PK) | |
| `round_key` | text | Paid rows only (nullable since 061) |
| `intent_id` | uuid | Paid rows only (nullable since 061) |
| `tg_id` | text | Recipient |
| `username` | text | Telegram username, or `gifted_<tg_id>` for a gift |
| `audience_bot` | text | `botA` / `botB` |
| `telegram_payment_charge_id` | text | Paid rows only (nullable since 061) |
| `paid_at` | timestamptz | |
| `source` | text | `purchase` / `granted` |
| `giveaway_id` | uuid | Set on granted rows |
| `granted_by` | text | Reserved for an attributing admin |

A `raffle_tickets_source_shape` check forces paid rows to carry their purchase
fields and granted rows to carry `giveaway_id` and no charge. A `before insert`
trigger refuses a granted row whose account registered after its giveaway's
`reference_at`.

---

## Map

| Table | Purpose |
| --- | --- |
| `map_party_posts` | Party pins: host, location, duration, capacity, sought roles, join cost, moderation status |
| `map_party_post_intents` | Paid party-post purchases |
| `map_cruising_spots` | Community cruising spots with vote counts and expiry |
| `map_cruising_spot_votes` | One row per voter per spot |
| `map_activity_reports` | User reports against a pin |
| `map_activity_moderation_events` | Admin actions on reports (audit trail) |

---

## Social

| Table | Purpose |
| --- | --- |
| `profile_interests` | "Interested" pings, one per sender/recipient pair |
| `profile_known_requests` | "We have met" requests |
| `profile_known_self_reviews` | Private self-reviews before a Known request |
| `flying_messages` | Posted flying messages |
| `flying_message_intents` | Paid flying-message purchases |
| `flying_message_cooldowns` | Per-user send cooldown |

---

## Payments and bookkeeping

| Table | Purpose |
| --- | --- |
| `transactions` | Payment receipts; `telegram_payment_charge_id` is unique, which is the idempotency key |
| `purchases` | Long-lived entitlements |
| `payment_refund_events` | Every refund attempt and its resolution |
| `ton_payment_intents` | TON/Gram payment intents with tx hash matching |
| `pending_pass_purchases` | A pass bought while a prior write was in flight |
| `pending_access_rechecks` | Access state that must be re-verified at next launch |
| `vip_grant_notices` | In-app congratulations awaiting acknowledgement |
| `raffle_rounds`, `raffle_ticket_intents`, `raffle_awards`, `raffle_payment_recovery_attempts` | The retired monthly raffle, retained as a payment audit trail |
| `schema_migrations` | Which migrations have been applied |

---

## What the GUI reads directly through the Worker

| GUI need | Worker route | Tables |
| --- | --- | --- |
| Sign in / profile | `POST /api/auth` | `profiles`, `app_roles`, `app_settings`, `vip_grant_notices` |
| Nearby grid & map | `POST /api/nearby` | `profiles` via `get_nearby_users()` |
| Status bar counters | `POST /api/spin/state` | `spin_credits` |
| Wheel | `POST /api/spin`, `/api/spin/purchase` | `spin_credits`, `spin_intents`, `spin_awards` |
| Flying messages | `/api/messages*` | `flying_messages`, `flying_message_intents` |
| Map activities | `/api/map/*` | `map_party_posts`, `map_cruising_spots`, reports |
| Admin | `/api/admin/*`, `/api/roles`, `/api/settings` | `app_roles`, `app_settings`, `profiles`, `spin_*` |

No table is read by the browser directly; there is no Supabase client in this
repository.
