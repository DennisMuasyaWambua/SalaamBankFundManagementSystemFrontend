# Salaam Fund Management — Frontend

Next.js 16 (App Router, TypeScript, Tailwind v4) front end for the Go fund management service in
`../FundManagementBackend`. The visual language is ported from the approved prototype
(`../FundManagementBackend/index.html`).

## Running

```bash
npm install
npm run dev          # http://localhost:3000
```

`.env.local`:

```
BACKEND_URL=http://localhost:8080
SESSION_COOKIE_NAME=sib_session
```

Start the Go service first (`go run ./cmd` in the backend repo).

## How it talks to the Go API

The browser never calls `:8080` directly. It calls this app's route handlers, which forward to the
Go service server-side:

```
browser → /api/auth/login|register  → Go /api/auth/…      (sets the session cookie)
browser → /api/auth/oauth/start     → redirect to Go, which redirects to Google
browser → /auth/callback?code=…     → redeems the code, sets the cookie, lands on /dashboard
browser → /api/proxy/<path>         → Go /api/<path>      (adds Authorization: Bearer)
server  → lib/api/server.ts         → Go /api/…           (page-level reads)
```

Two things fall out: **the Go service needs no CORS configuration**, and the bearer token lives in
an httpOnly cookie rather than in JavaScript.

`src/lib/api/endpoints.ts` is the single list of backend routes and the permission each one
demands — keep it in step with `internal/routes/routes.go`.

### Session cookie

The cookie holds the token, a trimmed user record and the permission names. It deliberately does
**not** carry the role's full permission objects: cookies are capped at ~4KB and a browser drops an
oversized one silently. See `slimUser` in `src/lib/auth/session-response.ts`.

## Microsoft (Outlook) sign-in

Set these in the backend `.env`, then restart the Go service:

```
MICROSOFT_OAUTH_CLIENT_ID=…
MICROSOFT_OAUTH_CLIENT_SECRET=…
MICROSOFT_OAUTH_TENANT_ID=…          # your Entra tenant GUID; blank = any work/school tenant
OAUTH_REDIRECT_URL=http://localhost:8080/api/auth/oauth/microsoft/callback
FRONTEND_URL=http://localhost:3000
```

In the Azure portal: **Entra ID → App registrations → New registration**, add
`OAUTH_REDIRECT_URL` as a Web redirect URI, then create a client secret under
**Certificates & secrets**. Delegated permissions needed: `openid`, `profile`, `email`,
`User.Read`.

The domain restriction is enforced in three places: the tenant the app is registered against,
a `domain_hint` sent to Entra, and — the one that actually decides — a server-side check of the
address Graph returns before any account is provisioned. Graph leaves `mail` null on accounts with
no mailbox, so the callback falls back to `userPrincipalName`. Until the credentials are set, the
button returns a clear "not configured" message.

## Role-based access

`GET /api/auth/me` and the login response return the permission names the signed-in role grants.
The sidebar hides screens the role cannot reach (`src/config/navigation.ts`), action buttons check
`can(...)` from `useAuth()`, and pages render a "Not available for your role" panel on a 403. None
of that is a security boundary — the Go routes enforce the same permissions regardless.

## Which screens are live

| Screen | Endpoint |
| --- | --- |
| Dashboard | `GET /api/dashboard/summary` |
| Clients (list, create) | `GET`/`POST /api/clients` |
| Portfolios (list, create) | `GET`/`POST /api/portfolios` |
| IPS & Mandates (list, create) | `GET /api/ips`, `PUT /api/portfolios/{id}/ips` |
| Orders (create, check, approve, reject) | `/api/orders…` |
| Approvals (decisions) | `GET /api/orders` + the order decision routes |
| Custody & Reconciliation | `POST /api/reconciliation/run` |
| Valuation & NAV | `POST /api/valuation/run` |
| Reports, cash export, maturity ladder, compliance export | `GET /api/reports/{kind}` |
| Administration (users, roles, role assignment) | `/api/admin…` |
| Accounting (all ten tabs) | `/api/accounting/…` |
| Audit Trail | `GET /api/audit` |
| Property (register, tenants & leases, documents, rent collection, expenses, valuations) | `/api/property/…` |
| Sukuk, Fixed Deposits, Special Fund, Financing, Pipeline | tables are prototype figures; their **create** actions write real orders |
| Cash, Maturity, Shariah, Risk, Compliance | prototype tables from `src/lib/demo/` |

Every screen states its source in the header, so nothing on a demo can be mistaken for a real
position.

### One capture flow, many screens

The ERD models investments as `orders(order_id, portfolio_id, asset_id, status)` — there are no
separate property, sukuk, placement or financing tables. So "Buy / Sell Sukuk", "New Placement",
"Add Property", "New Special Fund Investment", "New Financing" and "New Opportunity" are all the
same `OrderCaptureModal`, parameterised by asset class and side, writing to `POST /api/orders`.
Each one enters the maker-checker-approver queue like any other order.

### The property module

`/property` is one card driven by a lifecycle strip — Properties, Tenants &
Leases, Documents, Rent Collection, Expenses, Valuations — with the actions
each stage offers beside it. The module keeps no ledger of its own: a rent
invoice is an accounting `Invoice` (kind "Rent") linked to its lease, a rent
receipt is the same receive-payment posting the receivables tab uses, and an
expense is a `Bill` linked to the property. Both post the moment they are
saved, so they need `accounting:write`, while the register itself (property,
tenant, lease, valuation, document) needs `portfolios:write`. Rent posts to
1150 / 4000 and costs to 5100 / 2200 — those accounts must exist in the
chart of accounts, and the modal says so.

Amount fields on the property forms are `CalcInput`s (`components/ui`): type
`52894.40/4` or `=1.5m*129.5` and the field works it out on Enter or blur,
the way a spreadsheet cell does. The parser in `lib/calc.ts` handles numbers,
`+ − × ÷ ^`, brackets, `%` and the `k`/`m`/`b` shorthands; nothing is ever
passed to `eval`.

### The accounting hub

`/accounting` is ten tabs over one capture point. The shell renders server-side
with the KPI totals, the portfolios a movement can belong to and the chart of
accounts a journal can address; each tab then loads its own panel on first open,
so opening the page does not pull ten reports.

`usePanelData` takes a memoised loader and derives `pending` by comparing the
snapshot it holds against the request in flight, rather than flipping a flag
inside an effect. That keeps it clean under the React Compiler lint rules and
means changing a filter leaves the previous rows on screen instead of blanking
the table.

Two things the UI states rather than hides:

- **A capture is not a posting.** A movement saved by a maker sits at `PENDING`
  and appears in the transaction ledger only. It reaches the client funds
  ledger, the statements and the financial statements when a checker posts it.
  The **Post** button is disabled with the reason named for the account that
  captured the row, because the service refuses it on identity.
- **Realised and unrealised gains are not reported.** Both need a market price
  and no price feed is modelled, so the investment accounting panel says so
  instead of showing zeros. Accrued profit is likewise blank, with the reason,
  wherever an accrual would be meaningless — a sukuk's price field is a price,
  not a rate, and an unapproved order has not been placed.

The client-funds control formula is calculated per portfolio by the service:

```
opening + receipts − investments + profit − fees − withdrawals ± transfers = closing
```

### Permission-gated actions

An action a role cannot use renders **disabled with the permission named in its tooltip**, rather
than disappearing. A missing button reads as a broken screen; a disabled one explains itself. The
sidebar still hides whole screens the role cannot open.

## Structure

```
src/
  app/
    (auth)/            login, register
    (app)/             the prototype screens, behind the sidebar shell
      accounting/      the ten-tab hub: workspace shell, panels, capture modal
    api/               route handlers: auth, oauth start, backend proxy
    auth/callback/     OAuth landing route
  components/
    layout/            sidebar (permission-filtered), topbar
    ui/                card, table, pill, modal, form, calc-input, charts, workflow, toolbar
    auth/              Google button
    dashboard/         profit trend chart, AUM share tables
    investments/       order capture modal
    property/          lifecycle workspace and the add property / tenant / lease / invoice / payment / expense / valuation / document forms
  lib/
    api/               http client, endpoint+permission list, server-side reads
    auth/              session cookie, user/permission context
    demo/              prototype figures for screens without endpoints
    types.ts           mirrors internal/models/models.go, field-for-field
  config/navigation.ts sidebar structure and per-screen permissions
  middleware.ts        redirects unauthenticated requests to /login
```

## Design tokens

Defined once in `src/app/globals.css` (`@theme`), taken from the prototype: deep green `#092f2c`,
gold `#b7792b`, page `#f4f6f8`, text `#17263b`, plus the green/amber/red/blue status palette.
Component classes (`.card`, `.pill`, `.table`, …) sit in the `components` layer so per-instance
Tailwind utilities still override them.
