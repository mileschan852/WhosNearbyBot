# Optimisation

Concrete improvements worth making, ordered by value per hour. Each says what is
wrong today, what to do, and how to tell whether it worked. Nothing here is
speculative: each item points at code that exists.

---

## P1 — Correctness and money

### 1. `App.tsx` is 7,600 lines in one component

**Today:** every screen, dialog, admin panel, filter and piece of state lives in
one function. A change to the giveaway dialog re-renders the map, the grid, and
every list. Reviewing a diff is genuinely hard, and the file is the reason the
tests lean on source-text assertions.

**Do:** extract in the order the file is already organised:

1. Admin menu + its dialogs into `src/modules/admin/AdminMenu.tsx`.
2. The profile card / detail sheet into `src/modules/profile-card/`.
3. Filter panel into `src/modules/grid-filter/FilterPanel.tsx`.
4. Session state into a `useSession()` hook.

**Measure:** `wc -l src/App.tsx` under 3,000; no test needs to change meaning
except the source-text ones, which should be replaced by render tests as each
piece moves out.

### 2. Client-side filtering over the whole nearby set

**Today:** `/api/nearby` returns everyone in a 50 km radius, and the browser then
filters by gender, age, height, role, safety, playstyle, location and group size,
with `hideNonMatching` deciding whether to hide or dim.

**Do:** push the filter that the user has actually enabled into `get_nearby_users`
as parameters. Keep the client filter as the render-time pass.

**Measure:** the `processed` array length before filtering, on a dense area;
`/api/nearby` payload size.

### 3. Giveaway eligibility is enforced twice, and the second copy is load-bearing

**Today:** the Worker computes `reference_at`, the SQL function filters on
`profiles.created_at`, and a trigger re-checks the `raffle_tickets` insert. That
is correct but easy to break: a future `grant_spins_to_all` rewrite that skips
the trigger would silently regress.

**Do:** keep both, and add an integration test that inserts a granted ticket for
a profile created after `reference_at` and asserts the trigger raises. The test
needs a real Postgres; the repo already skips such tests when `psql` is absent,
so follow that pattern.

**Measure:** the test fails when the trigger is dropped.

### 4. Settings reads happen on every sign-in and every grant

**Today:** `loadAppDestinations` issues one PostgREST query per call. Sign-in,
every VIP grant, every reset, and every giveaway announce each pay a round trip.

**Do:** memoise per `(env, instance)` for the lifetime of the isolate, with the
same pattern `getCustomAppInstances` already uses for the registry, and accept up
to ~60 s of staleness. An admin changing a destination can wait a minute.

**Measure:** PostgREST request count per sign-in in `wrangler tail`.

---

## P2 — Performance

### 5. The status bar re-renders on every `uiClock` tick

**Today:** `onlineUserCount` is computed from `uiClock`, which ticks every
second while the wheel dialog is visible, so the bar (and its parent) re-render
once a second even during a spin.

**Do:** compute the online count in a `useMemo` keyed on `discoveryProfiles`
only, and let "online" age out on the 15-minute boundary rather than every tick.
A profile cannot go offline in one second.

**Measure:** React DevTools highlight-updates on `status-bar` during a spin.

### 6. The map bundle is loaded eagerly on the grid

**Today:** `NearbyMapModule` is a separate chunk (209 kB) but the app still
imports it at module scope; the chunk is fetched on first paint.

**Do:** `React.lazy` the map module and mount it only when `view === 'map'` or
`map_visible` is set for the caller.

**Measure:** `dist/assets/index-*.js` transfer on a cold load; the number of
network requests before the grid is interactive.

### 7. Marker clustering rebuilds on every poll

**Today:** the clustered marker tree is rebuilt whenever `users` changes, which
is every refresh.

**Do:** diff by `id` and only add/remove markers whose coordinates or `last_seen`
changed.

**Measure:** time from `setUsers` to first paint of the map at 500 markers.

---

## P3 — Developer experience

### 8. Contract tests assert against source text

**Today:** several tests read `App.tsx` and regex it. They catch accidental
regressions, but they also fail on a harmless reformat and cannot catch a real
logic bug.

**Do:** as components are extracted (item 1), replace each source-text assertion
with a real render assertion using the same `react-dom/server` harness that
`status-bar.test.mjs` already proves works.

**Measure:** the number of tests that contain `readFileSync(... 'App.tsx')`.

### 9. No lint rule against inline styles

**Today:** styling is inline everywhere. A design change touches hundreds of
string literals.

**Do:** not a rewrite — introduce CSS custom properties for the palette
(`#1e1e1e`, `#181818`, `#e11d48`, `#4ade80`, `#f5c518`) and reference them, so a
theme change is one file. Leave layout inline.

**Measure:** the number of distinct hex literals in `src/`.

### 10. Startup budget is documented but not enforced

**Today:** `scripts/benchmark-mobile-startup.mjs` and
`docs/mobile-startup-baseline.md` exist, but nothing fails when startup regresses.

**Do:** record the baseline in CI and fail the build when TTI grows by more than
20% over it.

**Measure:** the CI step's runtime and the benchmark's own reported number.

---

## Deliberately not doing

- **A state library.** The app has one owner component and prop-drilling is
  shallow. A store would add indirection without removing any bug.
- **Server-side rendering.** The Mini App is always a logged-in SPA; there is
  nothing to render before `initData` arrives.
- **Replacing Leaflet.** The map works and its bundle is the largest single cost
  but not the largest problem; the grid is the primary surface.
