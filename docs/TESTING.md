# Testing

| Command | What it covers | Needs |
|---|---|---|
| `npm test` | 41 unit tests: modifier validation & pricing, tax/discount maths, payments & change, KHQR never auto-verified, cash-drawer closing, loyalty, recipe stock deduction (units, multipliers, modifiers), KDS routing/state machine, report definitions, RBAC matrix. + 15 integration tests when `TEST_DATABASE_URL` is set | nothing |
| `npm run test:integration` | 15 integration tests on a throw-away embedded PostgreSQL: customised order pricing, idempotent submit, ticket routing, cash payment → sale → stock → loyalty, **3 concurrent payments → 1 sale/1 deduction**, offline-cash guard, KHQR pending→verify, points + store credit split, refund + restock, table split/merge, QR approval, tenant isolation, inventory reasons/transfers/counts, register close, reports vs real sales | downloads PostgreSQL binaries from npm on first run |
| `npm run build && npm run test:e2e` | 52 HTTP checks against the production server: login, RBAC (cashier/barista/manager/owner/super-admin), menu, server-side pricing, KDS workflow, receipts, refunds with manager PIN, QR customer flow (no discounts possible, forged token), KHQR verification, reports, CSV, register close, offline sync idempotency | same |

Against your own database: `TEST_DATABASE_URL=postgresql://… npx vitest run` (**wipes that DB's public schema**).

Not covered: automated browser tests of the React screens, load testing, real printers, real payment providers.
