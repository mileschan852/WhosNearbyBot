# Contributing

## Before you start

Read [`README.md`](README.md) and [`docs/architecture.md`](docs/architecture.md).
The important thing to internalise is the split: this repository is the GUI; the
Worker and the database live in the private `dating-app-backend` repository.
A change here cannot enforce a rule, only display one.

## Setup

```bash
npm ci          # installs dependencies and the pre-push publish guard
npm run dev     # Vite dev server on http://localhost:5173
```

Node 20.19+ is required; 22 and 24 are what CI and the maintainers use.

`npm ci` installs a pre-push hook (`scripts/install-publish-guard.mjs`) that
refuses a push to a repository or branch other than the one in
`publish-target.json`. If you legitimately need to push elsewhere, change
`publish-target.json` in the same commit rather than bypassing the hook.

## The loop

```bash
npm test            # every node:test suite
npm run lint        # oxlint
npm run build       # tsc -b && vite build && shared GUI artefacts
```

All three must pass before a commit. A change that only touches a `.md` file
still has to keep `npm run build` green, because the build copies the docs.

## Tests

Tests are `node:test` files under `test/`, named `*.test.mjs`. Two flavours:

| Suffix | What it needs | What it does |
| --- | --- | --- |
| `*.test.mjs` | Node only | Pure logic, source-text contract checks, fixtures |
| `*.browser.test.mjs` | A Chromium binary | Renders a real screen and asserts on the DOM |

The browser suites skip (they do not fail) when no Chromium is found. Set
`CHROMIUM_PATH` to a binary to run them.

**Contract tests read source text.** Several suites assert against
`src/App.tsx` as a string (for example, that exactly one role-filter button is
rendered). That is deliberate: `App.tsx` is one large component and rendering
every state in a test is slower and flakier. If you refactor a screen, update
its contract test in the same commit; do not delete the assertion.

New behaviour needs a test. Pure helpers get a `*.test.mjs` next to the other
helper tests; UI state that has a helper belongs in that helper's test, not in a
new snapshot.

## Style

- Plain TypeScript/React, function components, no state library.
- Inline styles are the existing convention in `App.tsx`. New *modules* under
  `src/modules/` keep their own small style objects.
- Comments explain **why**, not what. A comment that restates the code is noise;
  a comment that records a product decision ("tickets never expire, so there is
  no expiry field") is the point.
- Never add a secret, a token, or a private URL to anything under `public/` or
  `src/`.

## Commits

One logical change per commit. The subject says what changed in the imperative
("Remove the Stars-spent tile"), and the body says why and names the files that
carry the rule. Update `CHANGELOG.md` in the same commit for anything a user
would notice.

## Documentation

If a change touches a screen, an environment variable, a settings key, or a
deploy step, update the matching file:

| Change | Update |
| --- | --- |
| A screen or admin control | `docs/admin-panel.md`, `README.md` |
| A table, column, or RPC the GUI reads | `docs/data-model.md` |
| A bot command or notification | `docs/telegram-bot.md` |
| A deploy or recovery step | `docs/runbook.md` |

Documentation is part of the change, not a follow-up.

## Pull requests

- Keep the diff focused; unrelated cleanups go in their own PR.
- Say what you tested and paste the command output (test counts, build result).
- If the change crosses into the Worker or a migration, link the
  `dating-app-backend` PR and apply the migration before merging the GUI change
  that depends on it.
- A reviewer will check the trust boundary first: does this change assume the
  client can be trusted?
