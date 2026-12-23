# BrewFlow POS: Smart Café & Coffee Shop POS

Multi-branch café POS with drink customization, tables, real-time barista/kitchen display, QR table ordering,
recipe-based inventory, loyalty, KHQR/cash/card payment recording, shifts & cash drawer, reports, offline checkout,
English/Khmer UI. Built with **Next.js 14 (App Router) + TypeScript, Prisma + PostgreSQL, Tailwind, Zustand, Recharts**.

## Quick start

```bash
cp .env.example .env            # set AUTH_SECRET (openssl rand -base64 48)
docker compose up -d            # PostgreSQL 16 on :5432  (or point DATABASE_URL at your own)
npm install
npx prisma migrate deploy       # applies prisma/migrations (baseline included)
npm run db:seed                 # demo café: 2 branches, menu, recipes, stock, staff, tables (no fake sales)
npm run dev                     # http://localhost:3000
```

Demo logins (password `Brew@12345`, manager/owner approval PIN `1234`):
`owner@demo.cafe` · `manager@demo.cafe` · `cashier@demo.cafe` · `barista@demo.cafe` · `kitchen@demo.cafe` · `admin@brewflow.app` (super admin).
**Change or delete these accounts before going live.**

First sale: sign in as cashier → *POS* → "Open register" → tap *Iced Latte* → customize → *Pay*. Open `/kds` as barista in a second window to see the ticket arrive.

## Architecture (one consistent stack)

| Concern | Implementation |
|---|---|
| UI | Next.js client pages, Tailwind, Lucide, Recharts, light/dark, responsive, PWA shell |
| API | Next.js route handlers (`src/app/api/**`), all wrapped by `route()` in `src/lib/api.ts`: session auth → permission check → Zod validation → branch resolution → JSON/error mapping |
| Business logic | `src/lib/domain/*` pure, unit-tested (pricing, payments, loyalty, stock, kitchen routing, reports) · `src/lib/services/*` transactional DB logic |
| DB | PostgreSQL via Prisma (`engineType = "client"` + `@prisma/adapter-pg`: no native engine binary, serverless friendly). 40 tables, UUID keys, `Decimal` money, FK constraints, indexes |
| Auth | Own signed-JWT session cookie (jose, httpOnly, SameSite=Lax) + bcrypt. User row re-checked each request so deactivation is immediate |
| Authorization | `src/lib/rbac.ts` role→permission matrix, enforced server-side per route; manager-PIN override for discount > 10 %/$5, cancel-after-send, refunds |
| Realtime | SSE (`/api/kds/stream`) + 5 s polling fallback (works on serverless) |
| Offline | Menu cached in IndexedDB; sales queued with a client idempotency key; `/api/sync` replays them; a sale is removed from the queue **only** when the server acknowledges it |
| Tenancy | Every query scoped by `businessId` (and `branchId`); owners switch branch with `x-branch-id` which is validated against their business |

### Money & integrity rules implemented
* Server recomputes every price, modifier, discount, tax and total. The browser's numbers are preview only.
* Integer-cent arithmetic; `Decimal(12,2)` columns; sale items snapshot name, price and recipe cost, so history never changes when the menu does.
* `clientRequestId` unique key → double-tap/retry/offline replay cannot create two orders. Payment endpoint takes a row lock (`SELECT … FOR UPDATE`) → exactly one sale and one stock deduction under concurrency (tested with 3 parallel payments).
* Stock deducted once per order (flag + unique movement key); every manual stock change requires a reason and is written to `InventoryMovement` + `AuditLog`.
* Bank / QR / **KHQR** payments are recorded as `PENDING` and need a manager to *verify* them. Nothing is auto-verified, because no payment-provider integration is configured. Integrating a provider means calling the same `verifyPayment` service from a webhook.

## Feature map

| Spec area | Where |
|---|---|
| POS, hold/resume, discounts, notes, order types, barcode, shortcuts (F2 search, F4 pay, F8 hold) | `/pos` |
| Drink customization (sizes, required/optional groups, min/max, prices, ingredient use, notes → barista ticket) | `/menu` → Modifier groups, `/pos` |
| Tables, floor status, move, merge, split bill, transfer cashier | `/tables`, `/orders` |
| KDS (barista/kitchen/overview, sound, timers, delay alerts, per-item ready) | `/kds` |
| QR ordering (table QR, customer menu, status, call staff, request bill, approval flow) | `/t/[token]`, `/tables`, Settings → QR |
| Menu, categories, branch price override API, happy hour, seasonal, featured, availability | `/menu` |
| Recipes, cost, margin, size-specific recipes, modifier consumption, waste, counts, low-stock alerts | `/menu` (recipe), `/inventory` |
| Suppliers, purchase orders, partial receiving, batches/expiry, transfers, valuation, movement history | `/inventory` |
| Customers, tiers, points earn/redeem, store credit, preferences, lifetime value | `/customers` |
| Payments (cash/change, card, bank, QR, KHQR, store credit, split), refunds, verification | `/pos`, `/orders` |
| Reports (revenue vs net sales vs gross profit vs net profit), charts, date/branch filters, CSV export | `/dashboard`, `/reports` |
| Staff accounts, clock in/out, register open/close, expected vs counted cash, shift report | `/staff` |
| Multi-branch, platform admin (super admin) | branch selector, `/settings`, `/platform` |

## Scripts
`npm run dev | build | start` · `npm test` (unit) · `npm run test:integration` · `npm run test:e2e` · `npm run typecheck` · `npm run db:seed`

## Known limitations (please read)
* **No browser/UI automated tests.** Domain logic, DB transactions and the full HTTP workflow are tested; screens were type-checked and built but not click-tested in a browser by me. Expect to polish visual details.
* Email/SMS are not sent: "digital receipt" generates a public unguessable link (`/r/<token>`) to copy/share.
* Rate limiting and the SSE hub are in-memory (single instance). For multiple instances use Redis/Upstash and Supabase Realtime (the polling fallback keeps KDS working meanwhile).
* Loyalty points record an expiry date, but no scheduled expiry job is included; birthday rewards and a reward catalogue are not automated (points redeem as a money discount).
* Per-branch price/availability is available via API (`PUT /api/products/:id/branch`) without a dedicated screen.
* Khmer translations cover navigation, POS, QR menu and key actions; remaining admin screens are English.
* Receipt printing uses the browser print dialog at 80 mm (no ESC/POS driver).
* Image storage: local `public/uploads`, or Supabase Storage via env vars. Use the latter on Vercel (read-only FS).

## Note on the baseline migration
`prisma/migrations/20261219000000_init/migration.sql` was generated from `schema.prisma` following Prisma's naming conventions and was applied and exercised against a real PostgreSQL 18 in the test suites. It was produced without Prisma's schema engine, so on your first run confirm there is no drift:
`npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <empty db url> --exit-code`
(exit code 0 = identical). If it reports drift, run `npx prisma migrate dev --name sync` once.
