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
browser → /api/auth/login          → POST {BACKEND_URL}/api/auth/login   (sets session cookie)
browser → /api/auth/register       → POST {BACKEND_URL}/api/auth/register
browser → /api/proxy/<path>        → {BACKEND_URL}/api/<path>            (adds Authorization: Bearer)
server  → lib/api/*.server.ts      → {BACKEND_URL}/api/...               (page-level reads)
```

Two things fall out of this: **the Go service needs no CORS configuration**, and the bearer token
lives in an httpOnly cookie rather than in JavaScript.

`src/lib/api/endpoints.ts` is the single list of backend routes — keep it in step with
`internal/routes/routes.go`.

## What is wired to real endpoints

| Screen | Endpoint | State |
| --- | --- | --- |
| Register | `POST /api/auth/register` | Live |
| Clients (list) | `GET /api/clients/list-clients` | Live — handler is a stub, so the table shows an empty state |
| Clients (create) | `POST /api/clients/create-client` | Live |
| Sign in | `POST /api/auth/login` | **Handler not implemented** — see below |
| Everything else | — | Prototype figures from `src/lib/demo/`, marked with a "Prototype data" badge |

Every screen states its source in the header, so nothing on a demo can be mistaken for a real
position.

## Contract the sign-in screen expects

`LoginHandler` in `internal/handlers/handlers.go` is currently an empty function. This app expects:

```
POST /api/auth/login
     { "email": "...", "password": "..." }

200  { "token": "<jwt>", "user": { "id": 1, "name": "...", "email": "...",
                                   "role_id": 4, "role": { "id": 4, "name": "RISK" } } }
401  plain text or { "message": "..." }
```

The token is then sent as `Authorization: Bearer <token>` on every proxied request, which is what
`CreateClientHandler` reads back out of the request context:

```go
user, ok := r.Context().Value("user").(models.User)
```

That lookup needs auth middleware on the `/api/clients` routes to put `models.User` into the
context — until it exists, the handler returns 401.

## Structure

```
src/
  app/
    (auth)/            login, register — outside the app shell
    (app)/             the 22 prototype screens, behind the sidebar shell
    api/               route handlers: auth + the catch-all backend proxy
  components/
    layout/            sidebar, topbar
    ui/                card, table, pill, modal, form, charts, workflow, toolbar
    investments/       pre-trade capture modal
  lib/
    api/               http client, endpoint list, server-side fetchers
    auth/              session cookie, user context
    demo/              prototype figures, one file per nav group
    types.ts           mirrors internal/models/models.go, field-for-field
  config/navigation.ts sidebar structure
  middleware.ts        redirects unauthenticated requests to /login
```

## Design tokens

Defined once in `src/app/globals.css` (`@theme`), taken from the prototype: deep green
`#092f2c`, gold `#b7792b`, page `#f4f6f8`, text `#17263b`, plus the green/amber/red/blue status
palette. Component classes (`.card`, `.pill`, `.table`, …) sit in the `components` layer so
per-instance Tailwind utilities still override them.
