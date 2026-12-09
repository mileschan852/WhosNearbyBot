# Security policy

## Reporting a vulnerability

Email the owner (see `package.json` `author`) or open a private security
advisory on GitHub. Do not open a public issue for anything that could expose
user data, payments, or the Telegram bot token.

Please include:

- what you did, step by step, so it can be reproduced;
- what you expected and what happened;
- the account or endpoint affected, if it is not obvious;
- whether any real money or real personal data was involved.

You will get an acknowledgement, and a fix or a reasoned refusal, rather than
silence.

## What this repository is, and is not

This repository is the **GUI only**. Everything under `public/` and `src/` is
served to every user's browser and must be treated as public.

That means:

- **No secrets here, ever.** No Supabase service key, no bot token, no payment
  provider key, no webhook secret. They live in Cloudflare Worker secrets and in
  the private `dating-app-backend` repository.
- **No trust decisions here.** The GUI cannot grant an entitlement. It renders
  what the Worker returns. Any rule enforced only in `src/` is a UX hint, not a
  security control.
- **`initData` is not a session.** The Worker re-verifies Telegram's HMAC
  signature on every authenticated request and checks `auth_date` freshness.
  The GUI passing `initData` proves nothing on its own.

## Trust boundary

```
Telegram client ──initData──▶ GUI (this repo, untrusted)
                                  │
                                  ├─ authenticated request ─▶ Cloudflare Worker
                                  │                              │
                                  │                              ├─▶ Supabase (service key, RLS on)
                                  │                              └─▶ Telegram Bot API
                                  └─ public read ─▶ /api/settings, public config
```

Every admin action (`/api/admin/*`) is re-authorized server-side against the
`app_roles` table. Hiding a button is not access control.

## Known deliberate trade-offs

- `/api/settings` is public. It returns three public links (channel, chat,
  notify channel). Nothing private is exposed.
- The notify channel name is world-readable by design: it is where
  announcements are posted.
- Admin-editable settings are validated server-side (`https://t.me/…` or
  `@channel` / `-100…` shapes) rather than free-form, so an admin cannot point
  them at `javascript:` or an arbitrary scheme.

## Dependencies

`npm audit` is run as part of routine maintenance. The GUI has a small
dependency surface (React, Vite, Leaflet, TON Connect) and no runtime server
dependencies. Do not add a dependency that needs Node built-ins at runtime: the
bundle runs in a browser and in the Telegram WebView.
