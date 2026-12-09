# Who's Nearby GUI

The Telegram Mini App interface for **Who's Nearby** and the **HKMO Date** launch
shell. One React application, two entry configurations, one shared backend.

- **Production (canonical):** <https://mileschan852.github.io/WhosNearbyBot/>
- **Production (Vercel mirror):** <https://project-wrqg7.vercel.app>
- **Backend:** [`dating-app-backend`](https://github.com/mileschan852/dating-app-backend) (private) — Cloudflare Worker + Supabase
- **HKMO Date shell:** [`HKMODate`](https://github.com/mileschan852/HKMODate) — launch page that loads this build

This repository is the GUI only. It holds no credentials, no database rules, and
no server logic. Anything under `public/` or `src/` is served to the browser and
must therefore be treated as public.

---

## What the app does

| Area | What it is |
| --- | --- |
| Discovery grid | Cards of people nearby, each with a green "online" dot when seen in the last 15 minutes |
| Status bar | Under the header: tickets, then **users online** (the green dots in the grid right now), then the wallet's Gram balance, and the caller's tier |
| Map | Leaflet map with party and cruising-spot pins plus activity reports |
| Daily swipe | One-at-a-time card deck over the same nearby pool |
| Filters | Gender, age, height, role, safety, playstyle, location, group size, M2M preference matching |
| Profile | Birth date, identity, measurements, preferences, mode (browsing / online / meet-up) |
| Wallet | TON Connect wallet with a live Gram balance in the status bar |
| Wheel of fortune | Spin for VIP, filter unlock, invisible mode or a hidden name |
| Flying messages | Short paid messages that scroll across everyone's screen |
| Known | One-time "we have met" requests with karma |
| Admin | Map-activity reports, party price, ticket gifts, profile reset, roles, app settings |

Everything paid runs through Telegram Stars or TON via the Worker. The GUI never
decides an entitlement; it renders what the Worker returns.

---

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19, TypeScript 6 |
| Build | Vite 8; `tsc -b` typechecks before every build |
| Styling | Inline styles plus one `index.css`; no CSS framework |
| Map | Leaflet 1.9 via react-leaflet 5, marker clustering |
| Wallet | `@tonconnect/ui-react` 3 |
| Tests | `node --test` (unit, contract and real-Chromium browser suites) |
| Lint | oxlint |
| Hosting | GitHub Pages (canonical), Vercel (mirror) |

---

## Repository layout

```
.
├── index.html                  Entry document; loads the Telegram SDK and config
├── public/
│   ├── config.json             Entry definitions (Who's Nearby + HKMO Date)
│   ├── favicon.png             Icon, also the TON Connect manifest image
│   └── tonconnect-manifest.json
├── src/
│   ├── App.tsx                 Application shell, state, admin UI, screens
│   ├── main.tsx                Mount + runtime config loading
│   ├── index.css
│   ├── assets/                 Star-menu app icons
│   ├── components/             ErrorBoundary, MapView, PaymentReviewPanel
│   ├── config/
│   │   ├── entries.ts          Entry config schema + resolution
│   │   ├── app-modules.js      Module toggles
│   │   ├── star-menu.js        Star menu item schema
│   │   └── resolve-app-entry.js
│   ├── modules/
│   │   ├── status-bar/         The thin bar under the header
│   │   ├── nearby-grid/        Grid + daily swipe
│   │   ├── map/                Map view and activity copy
│   │   ├── grid-filter/        Filter button shell
│   │   ├── navigation/         Bottom navigation
│   │   ├── star-menu/          Wheel of fortune panel
│   │   ├── profile-completion/ Profile form
│   │   ├── flying-message/     Flying message composer
│   │   └── wallet/             TON Connect wallet
│   └── utils/                  Pure helpers (filters, storage, entitlements)
├── scripts/                    Build artefacts, publish guard, benchmarks
├── test/                       node:test suites (*.test.mjs)
├── docs/                       This documentation
├── vercel.json                 Vercel mirror config
└── publish-target.json         Which repository/branch a publish may target
```

---

## Environment variables

The GUI ships **no secrets** and reads no provider credentials. Anything in
`public/` or `src/` is public.

| Variable | Where | Purpose |
| --- | --- | --- |
| `PAYMENT_WORKER_URL` (code constant) | `src/App.tsx` | Base URL of the Worker. Deliberately a reviewed constant rather than an env var: it is the one endpoint every authenticated request uses. |
| `CHROMIUM_PATH` | shell | Browser binary for the `*.browser.test.mjs` suites. Defaults to `chromium` on `PATH`; those suites skip without it. |
| `CI` | shell | Set to `true` by GitHub Actions; one artefact check only asserts the shared wrappers are byte-identical in CI. |
| `PAGES_URL` | deploy script | `scripts/check-published-pages-assets.mjs` fetches the deployed site after a Pages deploy. Set by the workflow. |
| `GITHUB_REPOSITORY`, `GITHUB_REF` | deploy script | The publish-target guard; set by Actions. |
| `GITHUB_STEP_SUMMARY` | deploy script | Where the HKMO Date asset check appends its result table in Actions. |

`WHOS_NEARBY_GUI_REPO_PATH` is **not** read here; it belongs to
`dating-app-backend`, whose admin tests read this repo's `public/config.json`.

See [`.env.example`](.env.example), which lists exactly these names. The
Worker's own secrets live in `dating-app-backend` and in Cloudflare Worker
secrets; the sharing model is in [`docs/shared-credentials.md`](docs/shared-credentials.md).

---

## Local setup

Node 20.19+ (22 LTS recommended; 24 also works).

```bash
npm ci          # also installs the pre-push publish guard
npm run dev     # Vite dev server on http://localhost:5173
```

`npm ci` runs `scripts/install-publish-guard.mjs`, which configures the
`gui-publish` remote and the pre-push hook that refuses a push to the wrong
repository or branch. Run `npm run setup:publish-guard` again after changing
`publish-target.json` or your remotes.

Opening the dev server in a plain browser works for layout work. Anything that
needs `Telegram.WebApp.initData` (sign-in, payments, admin) needs the Mini App
context: use Telegram, or point the app at a stubbed Worker as the browser tests
do.

---

## Tests

```bash
npm test                    # every suite
npm run lint                # oxlint
npm run build               # tsc -b && vite build && shared artefacts
```

The suite mixes three kinds of test:

1. **Unit** — pure helpers under `src/utils/`, executed directly.
2. **Contract** — assertions against the shipped source text and compiled
   components, so a change in real code fails the test rather than diverging
   from a copy.
3. **Browser** — real Chromium against a mocked Worker, driving the actual app
   (`*.browser.test.mjs`). These are the slow ones and they skip when no
   Chromium is installed.

Last known run: **249 tests, 249 pass, 0 fail.**

---

## Deploy

### GitHub Pages (canonical)

Pushing `main` triggers `.github/workflows/deploy.yml`, which verifies the
publish target, installs, builds, runs the tests, checks the HKMO Date loader
contract, deploys `dist/` to Pages, then re-fetches the deployed site to prove
`index.html` and its hashed assets resolve.

```bash
git push gui-publish main
```

The pre-push guard rejects an implicit main push, a mismatched repository, a
deletion, or a non-fast-forward update.

### Vercel (mirror)

The `whosnearbybot` Vercel project builds `npm ci → npm run build → dist` from
`vercel.json` and rewrites every path to `index.html` for client-side routing.
It is a secondary mirror; GitHub Pages remains canonical and Telegram launch
URLs point at Pages.

---

## Configuration

Entries live in `public/config.json`. Each entry sets its bot key, profile mode,
chat URL, module toggles, profile defaults and star-menu items. Schema and
validation rules are in [`docs/configuration.md`](docs/configuration.md) and
`src/config/entries.ts`.

**Three destinations that used to be hardcoded now come from the database** and
are edited in Admin Menu → App settings:

| Setting | Used by |
| --- | --- |
| Channel link | Grant notices and announcements |
| Chat button target | The bottom-nav chat button |
| Notify channel | Where grants are announced and pinned |

The Worker returns them at sign-in; the GUI falls back to the entry's configured
values if that lookup fails.

---

## Troubleshooting

**"Open Who's Nearby from Telegram to continue."** — `initData` is empty. The
page is open outside Telegram, or the bot has no Mini App URL configured.

**Blank grid with no error** — location permission was refused, or `dob` is
missing and the profile is incomplete. Both are explicit screens, not silent
failures.

**Admin menu missing** — the caller's role is not `admin`. Roles live in
`app_roles` in Supabase and the Worker checks them on every request.

**Payments say "access is still updating"** — the payment webhook has not
arrived yet. Refresh; the grant is idempotent.

**Pushed and the guard refused it** — you are on the wrong repository or branch,
or the push was not explicitly `gui-publish main`. See the guard's message; do
not bypass with `--no-verify`.

**Browser tests all skip** — install Chromium or set `CHROMIUM_PATH`.

**Build fails on `tsc -b`** — Node must be 20.19+. Older Node cannot parse the
TypeScript 6 configuration.

**Pages deploy succeeded but the site 404s on assets** — the post-deploy
`check-published-pages-assets.mjs` step fails in that case. Re-run the workflow
with `workflow_dispatch` rather than pushing an empty commit; GitHub's Pages API
occasionally fails to resolve the artifact it just uploaded.

---

## Runbook

| Task | Command / place |
| --- | --- |
| Deploy canonical | push `main`, or `git push gui-publish main` |
| Deploy the mirror | `vercel --prod` with the shared `VERCEL_TOKEN` (project `whosnearbybot`) |
| Rebuild a broken Pages deploy | Actions → "Deploy to GitHub Pages" → Run workflow |
| Typecheck only | `npx tsc -b` |
| Bundle size sanity | `npm run build`, read the `dist/assets` table |
| Roll back | revert the commit and push; Pages and Vercel both redeploy from `main` |

---

## Tests

| Suite | What it covers | Cost |
| --- | --- | --- |
| Unit | pure helpers in `src/utils/` | fast |
| Contract | assertions against shipped source and compiled output | fast |
| Browser | real Chromium against a mocked Worker, driving the app | slow, skipped without Chromium |

Latest verified run: **249 tests, 249 pass, 0 fail, 0 skipped** (Node 20.20,
Chromium present). `npm run lint` (oxlint) and `npm run build` (`tsc -b` +
Vite) both pass.

---

## Related documentation

- [`docs/architecture.md`](docs/architecture.md) — components, data flow, trust boundaries
- [`docs/data-model.md`](docs/data-model.md) — the real Supabase tables and columns this GUI reads
- [`docs/telegram-bot.md`](docs/telegram-bot.md) — what the bot actually does, and how to set it up
- [`docs/screens.md`](docs/screens.md) — every screen, its states, and where it lives in the code
- [`docs/admin-panel.md`](docs/admin-panel.md) — every admin control and what it changes
- [`docs/runbook.md`](docs/runbook.md) — deploy, roll back, debug
- [`docs/shared-credentials.md`](docs/shared-credentials.md) — the credential model and what was consolidated
- [`docs/OPTIMISATION.md`](docs/OPTIMISATION.md) — known performance and correctness improvements
- [`CHANGELOG.md`](CHANGELOG.md) — what changed and when
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — local loop, tests, commits
- [`SECURITY.md`](SECURITY.md) — trust boundary and how to report a vulnerability
- [`LICENSE`](LICENSE) — MIT
