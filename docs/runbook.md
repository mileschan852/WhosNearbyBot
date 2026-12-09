# Runbook

Operational procedures: deploy, verify, roll back, and the specific failures
worth knowing about.

Production endpoints:

| Thing | Value |
| --- | --- |
| Canonical GUI | <https://mileschan852.github.io/WhosNearbyBot/> |
| Vercel mirror | <https://project-wrqg7.vercel.app> |
| Worker | <https://whosnearbybot.mileschan852.workers.dev> |
| Worker health | `GET /api/health` → `{"ok":true,"version":"…"}` |
| Supabase project | `uslxmetypzqnuutbgbkl` (WhosNearby, ap-southeast-2) |

---

## Deploy the GUI (GitHub Pages)

Canonical path. Pushing `main` triggers the Pages workflow.

```bash
git checkout main
git pull --ff-only
npm ci
npm run lint
npm test
npm run build
git push gui-publish main
```

The workflow repeats build + tests before deploying, and verifies the publish
target first. Watch it:

```bash
gh run list --repo mileschan852/WhosNearbyBot --limit 3
gh run watch "$(gh run list --repo mileschan852/WhosNearbyBot --limit 1 --json databaseId --jq '.[0].databaseId')"
```

Verify the deployed bundle changed:

```bash
curl -s https://mileschan852.github.io/WhosNearbyBot/ | grep -o 'assets/index-[^"]*\.js'
```

---

## Deploy the GUI (Vercel mirror)

```bash
npx vercel --prod --token "$SECRET_VERCEL_COM_PASSWORD" \
  --scope team_eFoBsgWQYWkQOKK4gakDwmD9 --yes
```

Then check the deployment state:

```bash
curl -s -H "Authorization: Bearer $SECRET_VERCEL_COM_PASSWORD" \
  "https://api.vercel.com/v6/deployments?projectId=whosnearbybot&teamId=team_eFoBsgWQYWkQOKK4gakDwmD9&limit=1" \
  | jq '.deployments[0] | {uid, url, state, readyState}'
```

`readyState` must be `READY`. Anything else is a failed deploy and the previous
deployment is still serving.

---

## Deploy the Worker

The Worker lives in `dating-app-backend`. A push to `main` triggers the deploy
workflow, which builds the GUI for cross-repo contract checks, runs the backend
tests, and only then deploys.

```bash
cd dating-app-backend
npm test
node --check worker.js
npx wrangler deploy --token "$SECRET_CLOUDFLARE_COM_PASSWORD"
```

Verify:

```bash
curl -s https://whosnearbybot.mileschan852.workers.dev/api/health
```

---

## Apply a Supabase migration

Migrations are numbered SQL files. Apply in numeric order and **never** replay
an applied one.

```bash
# list what the project says is applied
psql "$DATABASE_URL" -c 'select version, name, applied_at from schema_migrations order by version;'
```

Through the Management API (used here) a migration is one POST to
`/v1/projects/<ref>/database/query` with `{"query": "<sql>"}`. Each file is
wrapped in `begin; … commit;` so a failure leaves nothing half-applied.

To rehearse without applying, replace the trailing `commit;` with `rollback;`
and run it; an empty result means the whole body parsed and executed.

After a migration that changes functions or tables, PostgREST's schema cache
must be refreshed — every migration ends with
`notify pgrst, 'reload schema';` for that reason.

---

## Verify a change is live

1. **Health:** `curl .../api/health` returns `ok: true`.
2. **Bundle:** the deployed `index.html` references the new asset hash.
3. **Behaviour:** open the Mini App from the bot, pull to refresh, and check the
   screen the change touched.
4. **Settings:** `curl '.../api/settings?bot=botB'` returns the three
   destinations you expect.

---

## Roll back

**GUI** — revert the offending commit and push again. Pages keeps the previous
deployments, but a revert commit is the honest record:

```bash
git revert --no-edit <sha> && git push gui-publish main
```

**Vercel** — promote a previous deployment:

```bash
curl -X POST -H "Authorization: Bearer $SECRET_VERCEL_COM_PASSWORD" \
  "https://api.vercel.com/v9/projects/whosnearbybot/rollback/<deploymentId>?teamId=team_eFoBsgWQYWkQOKK4gakDwmD9"
```

**Worker** — `npx wrangler rollback` restores the previous version.

**Database** — migrations are forward-only. Write a new migration that reverses
the change; do not edit an applied file.

---

## Troubleshooting

### The app loads but every request fails

`/api/auth` is the canary:

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  https://whosnearbybot.mileschan852.workers.dev/api/auth \
  -H 'Content-Type: application/json' -d '{"initData":"x","bot":"botB"}'
```

`400` (missing/invalid body) means the Worker is up. `5xx` means the Worker is
failing; check `npx wrangler tail`.

### Sign-in says "Telegram sign-in could not be verified"

- The Mini App is open from a different bot than `bot` claims.
- `auth_date` is older than the accepted window.
- The bot token the Worker holds does not match the bot that issued initData.

`getWebhookInfo` and the bot's token binding are the two things to check.

### Admin actions return 403

`app_roles` has no `admin` row for that username, or it was removed. The check
is per request, so a removed admin loses access immediately.

### Grant posted but not pinned

The bot is a member of the notify channel but is not an administrator with *Pin
messages*. The grant succeeded; the response's `notification.pinError` says so.
Fix by granting pin rights, not by retrying the grant.

### Ticket giveaway says "0 users received"

- The reference instant is now, and every account was created after it: check
  `profiles.created_at`.
- Almost certainly a clock/timezone problem in the database, not the app: verify
  `select now();` against `select max(created_at) from profiles;`.

### `notify pgrst: schema cache` errors right after a migration

The reload notification did not take. `NOTIFY pgrst, 'reload schema';` again, or
restart the project's PostgREST from the Supabase dashboard.

### Vercel build fails but Pages is fine

The mirror uses `npm ci`, which requires `package-lock.json` to be in sync. If
`npm install` was run locally, commit the updated lockfile.

---

## Routine checks

| Cadence | Check |
| --- | --- |
| After every deploy | `/api/health`, bundle hash, one screen in the app |
| Weekly | `gh run list` for failed workflows; `wrangler tail` for 5xx bursts |
| Monthly | Supabase disk and slow queries; confirm `schema_migrations` matches the repo |
| On any admin change | Re-check that the grant notices still pin |
