# Telegram bot

What the bot actually does, and how to set it up. There is no invented command
list here: the bot implements exactly two commands, and everything else is the
Mini App itself.

---

## What the bot is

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

---

## Commands

The bot is webhook-only. It does not poll, and it has no menu of admin commands.

| Command | Who can use it | What it does |
| --- | --- | --- |
| `/start` | anyone | Replies with a button that opens the Mini App (`https://t.me/<bot>?startapp`) |
| `/button` | admins only | Same, but replies with "HKMO Date:" instead of "Open HKMO Date:", for re-sharing the launcher |

`/start` and `/button` are the only two commands in the code
(`handleTelegramBotCommand` → `parseTelegramBotCommand`). A non-admin sending
`/button` gets no reply at all; the event is logged and acknowledged so Telegram
does not retry. Commands are rate limited (10/min for `/start`, 3/min for
`/button`, per sender).

Both replies are best-effort: a failed reply still answers `200 OK`, because a
non-2xx would make Telegram replay the update and could duplicate the message.

---

## What the bot does besides commands

Everything else the bot sends is triggered by the application, not by a command:

| Trigger | Message |
| --- | --- |
| VIP granted to a user | Posted in the notify channel with the channel link, then **pinned** |
| Profile reset performed by an admin | Same, for the reset |
| Ticket giveaway | Posted in the notify channel with the channel link, then **pinned**, and echoed into the app feed and every announcement destination |
| Flying message purchased | Delivered to the linked chats |
| Payment refunds | Telegram sends the refund update to the webhook; the Worker records it |

The notify channel and the channel link are **admin-editable** (Admin Menu →
App settings). Defaults come from migration 061:

| Setting | Default |
| --- | --- |
| Channel link (`channel_url_botB`) | `https://t.me/WhosNearby` |
| Chat button target (`chat_url_botB`) | `https://t.me/whosnearby` |
| Notify channel (`notify_channel_botB`) | `@WhosNearby` |

`botA` defaults to `https://t.me/HKMODate`, `https://t.me/hkmochat`, `@HKMODate`.

---

## Grant notices and pinning

When an admin grants VIP, gifts tickets, or resets a profile, the Worker:

1. Sends the notice to the configured **notify channel** with `sendMessage`.
   The text names what was granted and ends with the channel link.
2. Pins it with `pinChatMessage` (`disable_notification: true`).
3. Returns `{delivered, pinned, channel, messageId, pinError}` with the response.

If the bot can post but cannot pin — the common case is that it is not an
administrator in that channel, or was not granted pin rights — the message is
still delivered, the grant still succeeds, and the response carries
`pinned: false` plus a `pinError` explaining that pin rights are required. A
pin failure never breaks a grant and never rolls back an entitlement.

**To make pinning work:** add the bot to the notify channel as an administrator
with the *Pin messages* permission (or full admin).

---

## Setup

### 1. Create the bot

Talk to [@BotFather](https://t.me/BotFather):

```
/newbot          → name it, get the token
/setdescription  → what the bot is for
/setabouttext    → one line
/setcommands     → start - Open the app
```

Store the token as a Worker secret, never in a file:

```bash
npx wrangler secret put WHOSNEARBY_BOT_TOKEN
npx wrangler secret put HKMODATE_BOT_TOKEN
```

### 2. Configure the Mini App URL

In BotFather:

```
/newapp               (or /myapps → your app)
→ Web App URL: https://mileschan852.github.io/WhosNearbyBot/
→ Short name:   whosnearby
```

The short name becomes the `?startapp` target the `/start` button uses. The
launch URL must be HTTPS.

### 3. Set the menu button

Either through BotFather (`/setmenubutton`) or via the API:

```bash
curl -X POST "https://api.telegram.org/bot$TOKEN/setChatMenuButton" \
  -H 'Content-Type: application/json' \
  -d '{"menu_button":{"type":"web_app","text":"Open app","web_app":{"url":"https://mileschan852.github.io/WhosNearbyBot/"}}}'
```

### 4. Register the webhook

The Worker answers two paths. Prefer the instance-scoped one, which rejects
unknown instances before parsing the body:

```bash
curl -X POST "https://api.telegram.org/bot$TOKEN/setWebhook" \
  -H 'Content-Type: application/json' \
  -d '{
    "url": "https://whosnearbybot.mileschan852.workers.dev/api/webhook/botB",
    "secret_token": "'"$TELEGRAM_WEBHOOK_SECRET"'",
    "allowed_updates": ["message", "pre_checkout_query", "callback_query"]
  }'
```

`/api/webhook/botA` for the HKMO Date bot. The legacy unscoped `/api/webhook`
still exists but cannot tell instances apart, so use the scoped path.

`TELEGRAM_WEBHOOK_SECRET` must match the `secret_token` exactly; the Worker
compares it with a timing-safe comparison and returns `403` otherwise. Verify
with:

```bash
curl "https://api.telegram.org/bot$TOKEN/getWebhookInfo"
```

### 5. Add the bot to the notify channel

Add the bot as an **administrator** with *Post messages* **and** *Pin messages*.
Without pin rights grants still work; the pin is reported as failed.

---

## The app-side contract

The Mini App receives `Telegram.WebApp.initData` and sends it to
`POST /api/auth`. The Worker verifies the HMAC with the bot token for the
requested instance, checks `auth_date` freshness, and only then upserts the
profile. A forged or expired initData gets `401`.

The GUI never calls the Bot API. It opens Telegram links with
`Telegram.WebApp.openTelegramLink` and invoices with `openInvoice`.

---

## Debugging

| Symptom | Likely cause |
| --- | --- |
| `/start` replies but the button opens a blank page | Mini App URL is wrong or not HTTPS |
| App says "Open from Telegram to continue" | The page was opened in a browser, not from the bot |
| Webhook returns 403 | `TELEGRAM_WEBHOOK_SECRET` does not match the registered `secret_token` |
| Webhook returns 404 | The instance id in the path is unknown or disabled in `app_instance_registry` |
| Grant message arrives but is not pinned | The bot lacks *Pin messages* in that channel |
| `/button` silent | The sender is not in `app_roles` as `admin` |

Check the registered webhook with `getWebhookInfo`; `last_error_message` there is
Telegram's own report of the last failed delivery.
