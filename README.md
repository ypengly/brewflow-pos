# ☕ BrewFlow POS

<div align="center">

![Next.js](https://img.shields.io/badge/Next.js-14-black?style=for-the-badge&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Zustand](https://img.shields.io/badge/Zustand-State-2C3E50?style=for-the-badge)
![Recharts](https://img.shields.io/badge/Recharts-Charts-22B5BF?style=for-the-badge)
![SSE](https://img.shields.io/badge/Realtime-SSE-FFB454?style=for-the-badge)
![Multi-Branch](https://img.shields.io/badge/Architecture-Multi-Branch-8B5CF6?style=for-the-badge)
![Bilingual](https://img.shields.io/badge/Bilingual-English_·_ខ្មែរ-0EA5E9?style=for-the-badge)

**A multi-branch café POS.**

*Drink customization · Tables · Live barista/kitchen display · QR table ordering · Recipe-based inventory · Loyalty · KHQR/cash/card · Shifts · Reports · Offline checkout*

[🚀 Quick Start](#-quick-start) • [🏗️ Architecture](#-architecture) • [💰 Money & Integrity](#-money--integrity-rules-implemented) • [✨ Features](#-feature-map) • [⚠️ Known Limitations](#-known-limitations-please-read)

</div>

---

## 📖 Overview

**BrewFlow POS** is a **multi-branch café point-of-sale system** with drink customization, tables, a real-time barista/kitchen display, QR table ordering, recipe-based inventory, loyalty, KHQR/cash/card payment recording, shifts and cash drawer, reports, offline checkout, and **English/Khmer UI**.

### Core Idea

> **The server recomputes every price. The browser's numbers are preview only.**
>
> **One consistent stack from UI to database — with integrity rules enforced in code and tested under concurrency.**

### The Service Flow

```mermaid
flowchart LR
    Customer["👤 Customer<br/>scans table QR"] --> Order["📱 Order<br/>customize drink"]
    Order --> Pay["💳 Pay<br/>KHQR · cash · card"]
    Pay --> KDS["👨‍🍳 Kitchen display<br/><em>live SSE</em>"]
    KDS --> Barista["☕ Barista<br/>makes drink"]
    Barista --> Serve["🎉 Served"]
    Pay --> Stock["📦 Stock deducted<br/>once per order"]
    Stock --> Reports["📊 Reports<br/>revenue · profit"]
    Serve --> Loyalty["⭐ Loyalty<br/>points earned"]

    style Customer fill:#61DAFB,color:#000
    style Order fill:#8B5CF6,color:#fff
    style Pay fill:#FFB454,color:#000
    style KDS fill:#22C55E,color:#fff
    style Barista fill:#0EA5E9,color:#fff
    style Serve fill:#4CAF50,color:#fff
    style Stock fill:#FF6B6B,color:#fff
    style Reports fill:#FFD700,color:#000
    style Loyalty fill:#0f3460,color:#fff
```

---

## 🚀 Quick Start

```bash
cp .env.example .env            # set AUTH_SECRET (openssl rand -base64 48)
docker compose up -d            # PostgreSQL 16 on :5432 (or point DATABASE_URL at your own)
npm install
npx prisma migrate deploy       # applies prisma/migrations (baseline included)
npm run db:seed                 # demo café: 2 branches, menu, recipes, stock, staff, tables
npm run dev                     # http://localhost:3000
```

> 💡 **No fake sales are seeded** — **the demo café starts with menu, recipes, stock, staff, and tables, but no fabricated revenue.**

### 🔑 Demo Logins

> **Password for all accounts:** **`Brew@12345`** · **Manager/owner approval PIN:** **`1234`**

<div align="center">

| Email | Role |
|:-----:|:----:|
| **`owner@demo.cafe`** | **Owner** |
| **`manager@demo.cafe`** | **Manager** |
| **`cashier@demo.cafe`** | **Cashier** |
| **`barista@demo.cafe`** | **Barista** |
| **`kitchen@demo.cafe`** | **Kitchen** |
| **`admin@brewflow.app`** | **Super admin** |

</div>

> ⚠️ **Change or delete these accounts before going live.**

### 🎯 First Sale

1. **Sign in as cashier**
2. **POS → "Open register"**
3. **Tap *Iced Latte* → customize → *Pay***
4. **Open `/kds` as barista in a second window** — **the ticket arrives live**

---

## 🏗️ Architecture

### System Overview

```mermaid
flowchart TB
    subgraph UI["🖥️ UI Layer"]
        Pages["Next.js client pages"]
        Components["Tailwind · Lucide · Recharts<br/>light/dark · responsive · PWA shell"]
    end

    subgraph API["⚙️ API Layer"]
        Routes["Next.js route handlers<br/><em>src/app/api/**</em>"]
        Wrapper["route() wrapper<br/>session auth → permission check<br/>→ Zod validation<br/>→ branch resolution<br/>→ JSON/error mapping"]
    end

    subgraph DOMAIN["🧠 Business Logic"]
        Pure["src/lib/domain/*<br/><em>pure · unit-tested</em><br/>pricing · payments · loyalty<br/>stock · kitchen routing · reports"]
        Services["src/lib/services/*<br/><em>transactional DB logic</em>"]
    end

    subgraph DATA["🗄️ Data"]
        Prisma["Prisma<br/><em>engineType = client<br/>+ @prisma/adapter-pg</em>"]
        Postgres[("PostgreSQL<br/>40 tables · UUID keys<br/>Decimal money · FK · indexes")]
    end

    subgraph AUTH["🔐 Auth & Authz"]
        Session["Signed-JWT session cookie<br/><em>jose · httpOnly · SameSite=Lax</em><br/>+ bcrypt"]
        RBAC["RBAC matrix<br/><em>role → permission</em>"]
        Recheck["User row re-checked<br/>each request<br/><em>deactivation is immediate</em>"]
    end

    subgraph REALTIME["⚡ Realtime & Offline"]
        SSE["SSE<br/>/api/kds/stream"]
        Poll["5 s polling fallback"]
        IDB["IndexedDB<br/><em>menu cache · sales queue</em>"]
        Sync["/api/sync<br/><em>idempotent replay</em>"]
    end

    UI --> API
    API --> DOMAIN
    DOMAIN --> DATA
    API --> AUTH
    API --> REALTIME

    style UI fill:#61DAFB,color:#000
    style API fill:#000,color:#fff
    style DOMAIN fill:#8B5CF6,color:#fff
    style DATA fill:#316192,color:#fff
    style AUTH fill:#22C55E,color:#fff
    style REALTIME fill:#FFB454,color:#000
```

### 🧩 One Consistent Stack

<div align="center">

| Concern | Implementation |
|:-------:|---------------|
| **UI** | **Next.js client pages · Tailwind · Lucide · Recharts · light/dark · responsive · PWA shell** |
| **API** | **Next.js route handlers** *(`src/app/api/**`)* — **all wrapped by `route()` in `src/lib/api.ts`:** **session auth → permission check → Zod validation → branch resolution → JSON/error mapping** |
| **Business logic** | **`src/lib/domain/*`** *(pure, unit-tested)* — **pricing · payments · loyalty · stock · kitchen routing · reports** · **`src/lib/services/*`** *(transactional DB logic)* |
| **DB** | **PostgreSQL via Prisma** *(`engineType = "client"` + `@prisma/adapter-pg`)* — **no native engine binary, serverless friendly** · **40 tables · UUID keys · `Decimal` money · FK constraints · indexes** |
| **Auth** | **Own signed-JWT session cookie** *(jose · httpOnly · SameSite=Lax)* **+ bcrypt** — **user row re-checked each request so deactivation is immediate** |
| **Authorization** | **`src/lib/rbac.ts`** role → permission matrix — **enforced server-side per route** — **manager-PIN override for discount > 10%/$5, cancel-after-send, refunds** |
| **Realtime** | **SSE** *(`/api/kds/stream`)* **+ 5 s polling fallback** — **works on serverless** |
| **Offline** | **Menu cached in IndexedDB** — **sales queued with a client idempotency key** — **`/api/sync` replays them** — **a sale is removed from the queue ONLY when the server acknowledges it** |
| **Tenancy** | **Every query scoped by `businessId` and `branchId`** — **owners switch branch with `x-branch-id`, validated against their business** |

</div>

### Design Principles

<div align="center">

| Principle | Implementation |
|:---------:|---------------|
| **💰 Server is the source of truth for money** | **The server recomputes every price, modifier, discount, tax, and total** — **the browser's numbers are preview only** |
| **🧮 Integer cents** | **`Decimal(12,2)` columns** — **no floating-point drift** |
| **📸 Sale items are snapshots** | **Name, price, and recipe cost are snapshotted** — **history never changes when the menu does** |
| **🔒 Idempotency everywhere** | **`clientRequestId` unique key** — **double-tap, retry, or offline replay cannot create two orders** |
| **🔐 Row locks for concurrency** | **Payment endpoint takes a row lock** *(`SELECT … FOR UPDATE`)* — **exactly one sale and one stock deduction under concurrency** |
| **📦 Stock deducted once** | **Flag + unique movement key** |
| **📝 Manual stock changes are audited** | **Every change requires a reason** — **written to `InventoryMovement` + `AuditLog`** |
| **⏳ No auto-verified payments** | **Bank/QR/KHQR are `PENDING` and need a manager to verify** — **because no payment-provider integration is configured** |
| **🔌 Webhook-ready** | **Integrating a provider means calling the same `verifyPayment` service from a webhook** |

</div>

---

## 💰 Money & Integrity Rules Implemented

> **This is what makes BrewFlow POS trustworthy for real cafés.**

<div align="center">

| Rule | Implementation |
|:----:|---------------|
| **💯 Server recomputation** | **Every price, modifier, discount, tax, and total is recomputed on the server** — **the browser's numbers are preview only** |
| **🧮 Integer-cent arithmetic** | **`Decimal(12,2)` columns** |
| **📸 Snapshot history** | **Sale items snapshot name, price, and recipe cost** — **history never changes when the menu does** |
| **🔒 Idempotency** | **`clientRequestId` unique key** — **double-tap/retry/offline replay cannot create two orders** |
| **🔐 Concurrency safety** | **Payment endpoint takes a row lock** *(`SELECT … FOR UPDATE`)* — **exactly one sale and one stock deduction under concurrency** *(tested with 3 parallel payments)* |
| **📦 Stock deducted once** | **Per order, via flag + unique movement key** |
| **📝 Reasoned stock changes** | **Every manual stock change requires a reason** — **written to `InventoryMovement` + `AuditLog`** |
| **⏳ Manual payment verification** | **Bank / QR / KHQR payments are recorded as `PENDING`** — **need a manager to verify** — **nothing is auto-verified** |
| **🔌 Provider integration path** | **Integrating a provider means calling the same `verifyPayment` service from a webhook** |

</div>

---

## ✨ Feature Map

<div align="center">

| Spec Area | Where |
|:---------:|-------|
| **🖥️ POS, hold/resume, discounts, notes, order types, barcode, shortcuts** *(F2 search · F4 pay · F8 hold)* | **`/pos`** |
| **🧋 Drink customization** — **sizes, required/optional groups, min/max, prices, ingredient use, notes → barista ticket** | **`/menu`** *(Modifier groups)* · **`/pos`** |
| **🪑 Tables, floor status, move, merge, split bill, transfer cashier** | **`/tables`** · **`/orders`** |
| **👨‍🍳 KDS** — **barista/kitchen/overview, sound, timers, delay alerts, per-item ready** | **`/kds`** |
| **📱 QR ordering** — **table QR, customer menu, status, call staff, request bill, approval flow** | **`/t/[token]`** · **`/tables`** · **Settings → QR** |
| **🍽️ Menu, categories, branch price override API, happy hour, seasonal, featured, availability** | **`/menu`** |
| **📦 Recipes, cost, margin, size-specific recipes, modifier consumption, waste, counts, low-stock alerts** | **`/menu`** *(recipe)* · **`/inventory`** |
| **🚚 Suppliers, purchase orders, partial receiving, batches/expiry, transfers, valuation, movement history** | **`/inventory`** |
| **👥 Customers, tiers, points earn/redeem, store credit, preferences, lifetime value** | **`/customers`** |
| **💳 Payments** — **cash/change, card, bank, QR, KHQR, store credit, split; refunds, verification** | **`/pos`** · **`/orders`** |
| **📊 Reports** — **revenue vs net sales vs gross profit vs net profit, charts, date/branch filters, CSV export** | **`/dashboard`** · **`/reports`** |
| **👷 Staff accounts, clock in/out, register open/close, expected vs counted cash, shift report** | **`/staff`** |
| **🏢 Multi-branch, platform admin (super admin)** | **Branch selector · `/settings` · `/platform`** |

</div>

---

## 🧰 Scripts

<div align="center">

| Command | What It Runs |
|:-------:|-------------|
| **`npm run dev`** | **Development server** |
| **`npm run build`** | **Production build** |
| **`npm run start`** | **Serve the production build** |
| **`npm test`** | **Unit tests** |
| **`npm run test:integration`** | **Integration tests** |
| **`npm run test:e2e`** | **End-to-end tests** |
| **`npm run typecheck`** | **TypeScript type check** |
| **`npm run db:seed`** | **Seed the demo café** |

</div>

---

## ⚠️ Known Limitations *(Please Read)*

> **These are stated honestly by the author.**

<div align="center">

| Limitation | Details |
|:----------:|---------|
| **🧪 No browser/UI automated tests** | **Domain logic, DB transactions, and the full HTTP workflow are tested** — **screens were type-checked and built but not click-tested in a browser** — **expect to polish visual details** |
| **📧 No email/SMS** | **"Digital receipt" generates a public unguessable link** *(`/r/<token>`)* **to copy/share** |
| **⚡ In-memory rate limiting and SSE hub** | **Single instance only** — **for multiple instances use Redis/Upstash and Supabase Realtime** — **the polling fallback keeps KDS working meanwhile** |
| **⭐ Loyalty points record an expiry date** | **No scheduled expiry job** — **birthday rewards and a reward catalogue are not automated** *(points redeem as a money discount)* |
| **💲 Per-branch price/availability** | **Available via API** *(`PUT /api/products/:id/branch`)* **without a dedicated screen** |
| **🇰🇭 Khmer translations** | **Cover navigation, POS, QR menu, and key actions** — **remaining admin screens are English** |
| **🖨️ Receipt printing** | **Uses the browser print dialog at 80 mm** — **no ESC/POS driver** |
| **🖼️ Image storage** | **Local `public/uploads`, or Supabase Storage via env vars** — **use the latter on Vercel** *(read-only FS)* |

</div>

---

## 📝 Note on the Baseline Migration

> **`prisma/migrations/20261219000000_init/migration.sql` was generated from `schema.prisma` following Prisma's naming conventions** — **and was applied and exercised against a real PostgreSQL 18 in the test suites.**

> ⚠️ **It was produced without Prisma's schema engine**, so **on your first run, confirm there is no drift:**

```bash
npx prisma migrate diff \
  --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma \
  --shadow-database-url <empty db url> \
  --exit-code
```

**Exit code 0 = identical.**

> 💡 **If it reports drift, run `npx prisma migrate dev --name sync` once.**

---

## 🗺️ Roadmap

### ✅ Current

- [x] Next.js 14 App Router with TypeScript
- [x] Prisma + PostgreSQL with 40 tables and UUID keys
- [x] Tailwind, Zustand, and Recharts
- [x] Multi-branch architecture with per-business and per-branch scoping
- [x] **Own signed-JWT session cookie** with bcrypt
- [x] **RBAC role → permission matrix**, enforced server-side per route
- [x] **Manager-PIN overrides** for discount > 10%/$5, cancel-after-send, and refunds
- [x] **Zod validation** on every request
- [x] **Pure domain logic** in `src/lib/domain/*` — pricing, payments, loyalty, stock, kitchen routing, and reports
- [x] **Transactional DB logic** in `src/lib/services/*`
- [x] **`route()` wrapper** — session auth → permission check → Zod → branch resolution → JSON/error mapping
- [x] **SSE realtime** at `/api/kds/stream` with 5 s polling fallback
- [x] **Offline checkout** with IndexedDB menu cache and sales queue
- [x] **Client idempotency key** on every sale — **double-tap, retry, and offline replay cannot create two orders**
- [x] **Row-locked payments** — **exactly one sale and one stock deduction under concurrency** *(tested with 3 parallel payments)*
- [x] **Stock deducted once** per order via flag and unique movement key
- [x] **Manual stock changes** require a reason and are written to `InventoryMovement` + `AuditLog`
- [x] **Server recomputes every price, modifier, discount, tax, and total** — **browser numbers are preview only**
- [x] **Integer-cent arithmetic** with `Decimal(12,2)` columns
- [x] **Sale item snapshots** — name, price, and recipe cost frozen at purchase time
- [x] **Pending payment verification** — bank, QR, and KHQR require a manager to verify — **no auto-verification**
- [x] **Webhook-ready** — same `verifyPayment` service can be called from a provider webhook
- [x] **POS** — hold/resume, discounts, notes, order types, barcode, and shortcuts
- [x] **Drink customization** — sizes, modifier groups, required/optional, min/max, prices, ingredient use, notes
- [x] **Tables** — floor status, move, merge, split bill, transfer cashier
- [x] **KDS** — barista, kitchen, and overview views with sound, timers, delay alerts, and per-item ready
- [x] **QR ordering** — table QR, customer menu, status, call staff, request bill, and approval flow
- [x] **Menu** — categories, branch price override API, happy hour, seasonal, featured, and availability
- [x] **Inventory** — recipes, cost, margin, size-specific recipes, modifier consumption, waste, counts, and low-stock alerts
- [x] **Suppliers, purchase orders, partial receiving, batches/expiry, transfers, valuation, and movement history**
- [x] **Customers** — tiers, points earn/redeem, store credit, preferences, and lifetime value
- [x] **Payments** — cash/change, card, bank, QR, KHQR, store credit, split payments, refunds, and verification
- [x] **Reports** — revenue vs net sales vs gross profit vs net profit with charts and CSV export
- [x] **Staff** — accounts, clock in/out, register open/close, expected vs counted cash, and shift reports
- [x] **Multi-branch** and **platform admin** *(super admin)*
- [x] **English/Khmer UI** for navigation, POS, QR menu, and key actions
- [x] **PWA shell** with light/dark and responsive layouts
- [x] **Unit, integration, and e2e test suites**
- [x] **Seed with demo café** — 2 branches, menu, recipes, stock, staff, and tables, but **no fake sales**
- [x] **Baseline migration** applied and exercised against real PostgreSQL 18
- [x] **Drift check** documented via `prisma migrate diff`

### 🔜 Future Ideas

- [ ] **Browser/UI automated tests** — Playwright coverage of the core screens
- [ ] **Email/SMS delivery** for digital receipts
- [ ] **Redis/Upstash for rate limiting and SSE hub** — for horizontal scaling
- [ ] **Scheduled loyalty expiry job**
- [ ] **Birthday rewards and reward catalogue**
- [ ] **Per-branch price/availability UI** — currently API-only
- [ ] **Full Khmer translations** for remaining admin screens
- [ ] **ESC/POS receipt printing** — beyond browser print dialog
- [ ] **Payment provider webhook integration**
- [ ] **Additional report exports** — PDF, XLSX

---

## 🤝 Contributing

Contributions are welcome. Please:

1. Fork the repository
2. **Keep the server authoritative for money** — every price, discount, and total recomputed server-side
3. **Never trust client-submitted totals** — the browser's numbers are preview only
4. **Preserve idempotency** — every sale must carry a `clientRequestId`
5. **Keep row locks on payment endpoints** — concurrency safety depends on it
6. **Keep sale items as snapshots** — menu changes must not rewrite history
7. **Keep every query scoped by `businessId` and `branchId`**
8. **Never auto-verify a payment** — all manual methods are `PENDING` until a manager verifies
9. **Keep manual stock changes audited** — reason + movement + audit log
10. **Never ship an untested route** — the wrapper, RBAC, and Zod validation are not optional
11. Submit a Pull Request

### Guidelines

- **Never let the client decide a total**
- **Never allow duplicate sales from retries**
- **Never deduct stock twice for the same order**
- **Never auto-verify a bank, QR, or KHQR payment**
- **Never break the RBAC matrix** — every route checks permissions server-side
- **Never present a stub as a feature** — the **Known Limitations** section is the standard

---

## 📜 License

MIT — see [LICENSE](LICENSE) for details.

---

## 🙏 Acknowledgments

- **Prisma** — for a schema that's readable at 40 tables
- **`@prisma/adapter-pg`** — for a serverless-friendly Postgres client
- **Zod** — for validation that works on both sides of the wire
- **Every café owner who's ever been short in the cash drawer** — this one's for you

---

<div align="center">

### ☕ ORDER. MAKE. SERVE. RECONCILE.

**A multi-branch café POS.**

**The server recomputes every price. Every sale is idempotent. Stock is deducted once. Payments need a manager to verify.**

<br>

> 🧮 **Integer cents. Row locks. Snapshotted sales. Audited stock. Honest limitations.**

<br>

⭐ If BrewFlow POS helped you run a real café, consider giving it a star.

<br>

[⬆ Back to Top](#-brewflow-pos)

</div>
