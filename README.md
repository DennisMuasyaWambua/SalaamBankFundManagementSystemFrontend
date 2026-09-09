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
| Property, Sukuk, Fixed Deposits, Special Fund, Financing, Pipeline | tables are prototype figures; their **create** actions write real orders |
| Cash, Maturity, Shariah, Risk, Compliance, Audit | prototype tables from `src/lib/demo/` |

Every screen states its source in the header, so nothing on a demo can be mistaken for a real
position.

### One capture flow, many screens

The ERD models investments as `orders(order_id, portfolio_id, asset_id, status)` — there are no
separate property, sukuk, placement or financing tables. So "Buy / Sell Sukuk", "New Placement",
"Add Property", "New Special Fund Investment", "New Financing" and "New Opportunity" are all the
same `OrderCaptureModal`, parameterised by asset class and side, writing to `POST /api/orders`.
Each one enters the maker-checker-approver queue like any other order.

### Permission-gated actions

An action a role cannot use renders **disabled with the permission named in its tooltip**, rather
than disappearing. A missing button reads as a broken screen; a disabled one explains itself. The
sidebar still hides whole screens the role cannot open.

## Structure

```
src/
  app/
    (auth)/            login, register
    (app)/             the 22 prototype screens, behind the sidebar shell
    api/               route handlers: auth, oauth start, backend proxy
    auth/callback/     OAuth landing route
  components/
    layout/            sidebar (permission-filtered), topbar
    ui/                card, table, pill, modal, form, charts, workflow, toolbar
    auth/              Google button
    investments/       order capture modal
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
