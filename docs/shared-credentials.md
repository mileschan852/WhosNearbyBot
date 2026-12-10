# Shared credentials

Who's Nearby is deployed with **one account-level credential per provider**,
reused across every Miles project. This document describes that model for this
project: what is shared, what is project-scoped, where each value lives, and
which variable names the code reads.

It also records the credential standardisation performed on 2026-12-09, so the
next person does not have to re-derive it.

---

## The model

One token per provider, stored once — in the accounts secret store or the
deploy platform's secret manager — and referenced by every project through an
environment variable or Worker secret. No application holds its own copy and no
repository contains a value.

| Provider | Credential | Scope | Used by Who's Nearby for |
| --- | --- | --- | --- |
| GitHub | `GITHUB_TOKEN` (classic PAT, `mileschan852`) | account, all repos | push, Pages deploy, releases |
| Supabase | `SUPABASE_ACCESS_TOKEN` (org token) | org, management API | migrations, project config |
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` | **project** `uslxmetypzqnuutbgbkl` | Worker runtime |
| Cloudflare | `CLOUDFLARE_API_TOKEN` | account | Worker deploy (`dating-app-backend` CI) |
| Telegram | `HKMODATE_BOT_TOKEN`, `WHOSNEARBY_BOT_TOKEN` | **one bot each** | Bot API, webhook |

Account-level tokens are skeleton keys: one leaked PAT reaches every repo. The
Supabase `anon`/`service_role` keys and the Cloudflare D1/R2 bindings are
project-scoped and cannot reach another project.

There is **no Vercel credential** in this project. The GUI is hosted on GitHub
Pages only; the Vercel project that mirrored it was deleted on 2026-12-10.

---

## Where each value lives in this project

| Credential | Stored in | Read by |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions repository secrets on `dating-app-backend` | `deploy-worker-production.yml` |
| `SUPABASE_SERVICE_KEY` | Cloudflare Worker secret on `whosnearbybot` | `worker.js` (`serviceKey()`) |
| `SUPABASE_URL` | Cloudflare Worker secret | `worker.js` |
| `SUPABASE_ANON_KEY` | Cloudflare Worker secret (optional) | read-only fallback |
| `HKMODATE_BOT_TOKEN`, `WHOSNEARBY_BOT_TOKEN` | Cloudflare Worker secrets | `worker.js` (`getBotToken()`) |
| `TELEGRAM_WEBHOOK_SECRET` | Cloudflare Worker secret | `worker.js` (webhook auth) |
| `TON_PAYMENT_WALLET` | Cloudflare Worker secret (optional) | `worker.js` (Gram checkout) |

**The GUI repository (`WhosNearbyBot`) holds no credential at all.** It reads no
`import.meta.env` or `process.env` key that carries a secret; the Worker base URL
is a reviewed code constant. Anything in `public/` or `src/` is public, and the
Pages deploy uses the workflow's own `GITHUB_TOKEN`.

`.env.example` and `.dev.vars.example` list **names only**, with empty values.

---

## Standardisation applied on 2026-12-09

### Not consolidated, because it was already correct

A full audit of all three repositories found **no hardcoded or project-specific
secret anywhere** — not in `src/`, `public/`, `scripts/`, CI workflows, wrangler
config, tracked `.env` files, or in **any commit reachable from any ref**. Each
repository already referenced credentials only by environment variable name.

Specifically verified clean:

- `WhosNearbyBot` — full git history scanned for GitHub PATs, Telegram bot
  tokens, Supabase keys, JWTs and `sk-` keys: zero hits. No tracked `.env`.
- `HKMODate` — same scan, zero hits. No backend code, no env reads.
- `dating-app-backend` — same scan, zero hits. `.dev.vars` is git-ignored;
  `.dev.vars.example` carries names only.

### Names normalised

`dating-app-backend` previously accepted two interchangeable names for the
Supabase server key. `SUPABASE_SERVICE_KEY` is now the only one the code reads;
`SUPABASE_SERVICE_ROLE_KEY` was dropped from the Worker and from the code on
2026-12-09, after a `service_role`-only table read was proven to work through the
surviving name.

The bot token names were already normalised: `HKMODATE_BOT_TOKEN` and
`WHOSNEARBY_BOT_TOKEN` take priority, with `BOT_A_TOKEN` / `BOT_B_TOKEN` and the
single `TELEGRAM_BOT_TOKEN` kept as explicit fallbacks for older installations.
Nothing was deleted here because the fallbacks are live code paths.

### Dead names removed from the example files

`dating-app-backend/.dev.vars.example` was rewritten to match exactly what
`worker.js` and the owner CLI read. Names that the example omitted but the code
needs were **added** (`HKMODATE_BOT_TOKEN`, `WHOSNEARBY_BOT_TOKEN`,
`TON_PAYMENT_WALLET`, `SUPABASE_ANON_KEY`, the staging set, the CLI set) and no
name that the code does not read remains in the file.

`WhosNearbyBot/.env.example` was rewritten the same way. It previously
documented `WHOS_NEARBY_GUI_REPO_PATH`, which **this repository does not read**
(it belongs to `dating-app-backend`'s tests). The four variables the deploy
scripts actually read (`PAGES_URL`, `GITHUB_REPOSITORY`, `GITHUB_REF`,
`GITHUB_STEP_SUMMARY`) plus `CHROMIUM_PATH` and `CI` are now listed.

### Vercel environment variables

The Vercel project `whosnearbybot` was a static Vite build that needed **no
environment variables**; every entry it carried was dead. All 16 keys were
removed on 2026-12-09, the genuinely unused ones were deleted from the Worker
too, and the project itself was deleted on 2026-12-10. There is nothing left to
prune.

---

## Rotation

1. Rotate at the provider first; revoke the old value after cutover.
2. Update the single source of truth (secret store / Worker secret).
3. Redeploy or refresh the secret on every consumer. If `TELEGRAM_BOT_TOKEN` or
   a bot token changes, also reset the webhook (`POST /api/telegram/setup-webhook`)
   or the bot stops receiving updates.
4. Verify one representative action per project (push, deploy, Supabase query).
5. Confirm the old credential fails.

---

## Least privilege

- Scope `CLOUDFLARE_API_TOKEN` to Workers Scripts Edit only for this project.
- Prefer a fine-grained GitHub token limited to `mileschan852/WhosNearbyBot`,
  `mileschan852/HKMODate` and `mileschan852/dating-app-backend`.
- Keep the Worker on `SUPABASE_*` + bot tokens only; never add account tokens
  to its environment.
- The Supabase `service_role` key bypasses RLS. It belongs in the Worker secret
  only, never in the GUI, never in a browser bundle, never in `config.json`.