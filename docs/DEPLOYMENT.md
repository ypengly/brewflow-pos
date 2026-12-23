# Deployment guide

## Vercel + managed PostgreSQL (Neon / Supabase / RDS)
1. Create the database; copy a **pooled** connection string (PgBouncer/Neon pooler). Set `DB_POOL_MAX=5` for serverless.
2. Vercel project env vars: `DATABASE_URL`, `AUTH_SECRET` (32+ random chars), `APP_URL` (https://your-domain), and optional `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET` for product images.
3. Run migrations from CI or your laptop **before** the first deploy and on every schema change: `DATABASE_URL=<direct-url> npx prisma migrate deploy`.
4. First time only: `DATABASE_URL=<url> npm run db:seed` (or create a business via `/platform` as super admin after seeding just the admin).
5. Deploy. `npm run build` runs `prisma generate && next build`.
6. KDS realtime: SSE works on a single long-lived Node server; on Vercel it falls back to 5 s polling automatically.

## Docker / VPS
`docker build -t brewflow . && docker run -p 3000:3000 --env-file .env brewflow` (the container runs `prisma migrate deploy` on start). Put it behind HTTPS (Caddy/nginx); session cookies are `Secure` in production.

## Production checklist
- Rotate/remove all seeded demo accounts and PINs; set strong `AUTH_SECRET`.
- Backups: enable managed point-in-time recovery, or nightly `pg_dump -Fc "$DATABASE_URL" > brewflow-$(date +%F).dump` shipped off-box; test a restore monthly.
- Keep `AuditLog`, `Sale`, `InventoryMovement` forever (they are append-only by design); archive old `Notification` rows.
- Put the API behind a WAF/CDN rate limit for `/api/auth/login` and `/api/public/*` in addition to the built-in limiter.
- Time zone: reports bucket days in Cambodia time (UTC+7). Change `tz` in `src/lib/services/reporting.ts` and `src/lib/domain/pricing.ts` for other countries.
- HTTPS is required for camera/PWA features and secure cookies.

## Environment variables
See `.env.example`. `AUTH_SECRET` and `DATABASE_URL` are mandatory.
