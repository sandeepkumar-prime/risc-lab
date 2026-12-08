# RiskGuard: Financial Crime Compliance (Angular 15 sample)

RiskGuard is a medium-complexity, large-surface Angular 15 application modelled on
risk and compliance workbenches such as Genpact riskCanvas. It covers the core
anti-money-laundering (AML) and know-your-customer (KYC) workflow end to end:
transaction monitoring alerts, case investigation, customer due diligence,
sanctions/PEP screening, suspicious activity report (SAR) filing, detection-rule
tuning, and administration.

It was built as a **migration testbed** (for example Angular → Svelte/SvelteKit). It
deliberately uses a broad set of classic Angular patterns, has **no runtime
dependencies other than Angular and RxJS**, and needs **no backend**. Every
`/api/*` call is served in the browser by a mock API. Two public, keyless APIs are used
for reference data, and each has a bundled fallback.

## Run it locally

Requirements: **Node 18** (Angular 15 does not support Node 20+). With nvm:

```bash
nvm use          # reads .nvmrc (v18)
npm install
npm start        # http://localhost:4317
```

Production build: `npm run build` (output in `dist/riskguard`).

### Demo accounts

Every account uses the password **`demo123`**. You can also click a persona on the login page.

| User | Email | Role | Can do |
| --- | --- | --- | --- |
| Priya Sharma | priya.sharma@riskguard.demo | L1 Analyst | Triage alerts, screen, onboard |
| Mei Lin | mei.lin@riskguard.demo | Investigator | + cases, freeze accounts, draft SARs |
| Sarah Whitfield | sarah.whitfield@riskguard.demo | Compliance officer | + approve/file SARs, tune rules, override risk |
| Arjun Mehta | arjun.mehta@riskguard.demo | Administrator | + manage users |

Tom Becker (`tom.becker@…`) is an inactive account, so you can see the "account deactivated" error.

## Tests

The tests are written to be **reused against the migrated app** to prove that it
behaves the same. There are two layers:

| Layer | Runner | What it covers | Tests |
| --- | --- | --- | --- |
| Unit and contract (`src/**/*.spec.ts`) | Karma + Jasmine | Risk scoring, rule engine, fuzzy matching, workflow, PRNG, the golden seed dataset, every mock API route (auth, RBAC, validation, workflow, audit), persistence, and the pipes | 200 |
| End to end (`e2e/*.spec.ts`) | Playwright | Every page and workflow through the browser, all four roles, RBAC redirects, URL-driven filters, the unsaved-changes guard, error and loading states, persistence, public API fallbacks, keyboard use, and mobile layout | 252 |

```bash
npm run test:unit          # headless Chrome, single run
npm run test:coverage      # same, with a coverage report in coverage/riskguard
npm test                   # watch mode

npx playwright install chromium   # once
npm run test:e2e           # starts ng serve on :4317 (or reuses a running one)
npm run test:e2e:ui        # Playwright UI mode
npx playwright show-report # HTML report of the last run
npm run test:all           # both layers
```

### Re-using the end-to-end suite after a migration

The Playwright suite is black-box. It only uses accessible roles and names, visible
copy, URLs and the documented `localStorage` keys. It never touches Angular internals,
and uses only a handful of CSS class hooks (listed below). Point it at any build:

```bash
BASE_URL=http://127.0.0.1:5317 npx playwright test
```

When `BASE_URL` is set, Playwright does not start `ng serve`. Each test runs in a fresh
browser context, so it always starts from the seeded dataset. Both public APIs are
stubbed with fixtures in `e2e/fixtures/` (or forced offline), so runs are deterministic
and work without network access. Every test also fails if the page throws or logs a
console error.

To pass unchanged, the migrated app must keep this contract:

- **Same data.** Port `core/mock/seed.ts`, `core/utils/prng.ts` and the mock API
  unchanged. Assertions use exact IDs and counts: 140 customers, 2,656 transactions,
  108 open alerts, and new IDs such as `CS-02056`, `C10141` and `SCR-09026`.
- **Same storage keys.** `riskguard.mockdb`, `riskguard.mocksettings`,
  `riskguard.session` and `riskguard.theme`. The suite sets
  `riskguard.mocksettings` to zero latency before the app boots.
- **Same routes and query parameters.** For example `/alerts?status=open&priority=high`,
  `/cases/CS-02051` and `/screening?name=…`.
- **Same accessible names and copy.** Button labels, form labels, `aria-label`s, dialog
  titles (`role="dialog"` / `role="alertdialog"`), toast titles inside `.toasts`, and the
  `a–b of n` pagination label.
- **Same document titles**, in the form `Alerts · RiskGuard`.
- **The CSS hooks the suite still uses**, for widgets that have no natural accessible
  name: `.toasts`, `.stat-card`, `.status-strip`, `.hits`, `.examples`, `.checklist`,
  `.source-list`, `.kv-grid` and `.review-grid`.

If you change behaviour on purpose, update the matching spec. The spec names describe
the expected behaviour, so they double as an acceptance checklist.

### Re-using the unit specs

The specs only use matchers that Jasmine and Vitest share (`toBe`, `toEqual`,
`toBeCloseTo`, `toContain`, `toMatch`, `toBeGreaterThan`…), and real timers rather than
`fakeAsync`. To run them under Vitest, copy the framework-agnostic folders
(`core/utils`, `core/mock`, `src/testing`, and the `transform` logic of `shared/pipes`). Then
replace `HttpParams` from `@angular/common/http` with `URLSearchParams`. It is used as a
type in `core/mock/mock-api.ts` and constructed in `src/testing/api-harness.ts`, and the
mock only ever calls `.get()`.

## Features

| Area | What it does |
| --- | --- |
| **Dashboard** | KPIs, 30-day alert trend, scenario mix, case pipeline, risk distribution, SLA breaches, activity feed |
| **Alerts** | Filterable/sortable queue (URL-synced), bulk assign, detail with transactions, notes, timeline, disposition (close as false/true positive), escalate to case |
| **Cases** | Table and Kanban views, create case, role-gated status workflow (stepper), assignment, notes, evidence uploads, SAR drafting |
| **Transactions** | Explorer with advanced filters, totals, flagged-only, transaction detail panel |
| **Customers** | Risk-rated customer list; profile with activity chart, channel mix, weighted risk factors, accounts with live FX conversion, freeze/unfreeze, KYC documents, periodic review, risk override (CO/admin) |
| **Onboarding** | Four-step wizard with sync, cross-field and async validators (age ≥ 18, phone pattern, unique email), conditional fields for individuals vs businesses, a live risk preview, then automatic watchlist screening and a decision (approved / EDD / blocked) |
| **Screening** | Fuzzy (Jaro-Winkler) name screening against OFAC, UN, EU, UK HMT and PEP lists, hit decisions, history, watchlist browser |
| **SAR filings** | Status counters, list filters, reactive-form editor (FormArray subjects, typology picker, date-range validator, narrative length rule), filing checklist, and the workflow draft → in review → approved → filed, with a four-eyes rule (the preparer cannot approve) and return-with-comment |
| **Detection rules** | Six rule types (large cash, structuring, velocity, high-risk geography, round amounts, rapid movement), enable/disable, threshold editor with bounds, versioning, and a **backtest** of current vs proposed thresholds over 30–180 days |
| **Administration** | Users and roles (admin-only edits, with self-demotion prevented), permission matrix, searchable audit trail with CSV export, mock API controls (latency, failure injection, persistence, data reset) |

Cross-cutting features: global search, notifications, dark mode, toasts, confirm dialogs,
unsaved-changes guards, skeleton/empty/error states, responsive layout down to phone width.

## Architecture

```
src/app/
  core/
    models/            Domain types (Customer, Alert, Case, Sar, Rule …)
    mock/              In-browser backend: seed data, MockDbService (localStorage), routes, interceptor
    utils/             Pure logic: risk scoring, rule engine, fuzzy matching, workflow, seeded PRNG
    services/          HttpClient-based API services and app services (auth, toast, confirm, reference data)
    interceptors/      Auth → Loading → Error → FakeBackend
    guards/            AuthGuard, RoleGuard (route data.roles), PendingChangesGuard (CanDeactivate)
  shared/              Reusable components, pipes, directives, SVG charts, animations
  layout/              App shell (sidebar, topbar, search, notifications)
  features/            Lazy-loaded NgModules: auth, dashboard, alerts, cases, transactions,
                       screening, customers, sar, rules, admin
```

### Data

- **Mock API** (`core/mock/mock-api.ts`): 40+ REST-style routes with pagination, sorting,
  filtering, validation (422), conflicts (409), role checks (403) and audit logging.
  The data is seeded deterministically: 140 customers, about 2,600 transactions, 10 rules,
  and about 250 alerts produced by running the real rule engine, plus cases, SARs, screenings,
  180 watchlist entries and the audit log. State persists in `localStorage`. Reset it under
  *Administration → System & mock API*.
- **Public APIs** (no key needed, both have offline fallbacks):
  - Countries: `https://cdn.jsdelivr.net/npm/world-countries@5/countries.json`
  - FX rates: `https://open.er-api.com/v6/latest/USD`

### Angular patterns worth mapping during a migration

| Angular | Where | Svelte / SvelteKit equivalent to consider |
| --- | --- | --- |
| NgModules + lazy `loadChildren`, `PreloadAllModules`, route `title` | `app-routing.module.ts`, every feature module | File-based routes, `+layout.svelte`, `<svelte:head>` |
| Class guards (`CanActivate`, `CanActivateChild`, `CanDeactivate`) | `core/guards` | `+layout.ts` `load` redirects, `beforeNavigate` |
| Class resolver (`Resolve`) | `CustomerProfileResolver` | `+page.ts` `load` |
| HTTP interceptor chain | `core/interceptors`, `fake-backend.interceptor.ts` | `handleFetch` hook / fetch wrapper, MSW |
| Services + DI + `BehaviorSubject` state | `AuthService`, `ToastService`, `ConfirmService` | Svelte stores / runes in modules, context |
| RxJS `switchMap` / `combineLatest` list pipelines with URL query params | All list pages | `$page.url.searchParams` + `load`, derived stores |
| Typed reactive forms, `FormArray`, `FormRecord`, sync/async/cross-field validators | Onboarding wizard, SAR editor, rule editor | Superforms + Zod, or hand-written bindings |
| Template-driven forms (`ngModel`, `NgForm`) | Screening search, filters | `bind:value` |
| Structural directive with `else` (`*appHasRole`) | Throughout | `{#if}` with a helper |
| Attribute directives (`appClickOutside`, `appAutofocus`) | Shared | Svelte actions (`use:`) |
| Pure pipes (`money`, `relativeTime`, `statusLabel` …) | `shared/pipes` | Plain functions |
| Content projection (`ng-content select`) | Modal, page header | Slots / snippets |
| `@angular/animations` | Modal, toasts, drawers | `svelte/transition` |
| `OnPush`, `trackBy`, `async` pipe | Dashboard, lists | Fine-grained reactivity, keyed `{#each}` |

The `core/utils` folder (risk scoring, rule engine, fuzzy matching, workflow) and
`core/mock` are framework-agnostic TypeScript and can be moved across unchanged.
