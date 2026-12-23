// Full-stack API workflow test: boots an embedded PostgreSQL, applies migrations, seeds data, starts the production
// server (run `npm run build` first) and drives the cashier -> barista -> payment -> stock -> report workflow over HTTP.
// Usage: npm run build && npm run test:e2e
import EmbeddedPostgres from 'embedded-postgres';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
const ROOT = process.cwd(), URL_DB = 'postgresql://brewflow:brewflow@localhost:5433/brewflow', BASE = 'http://localhost:3111';
fs.rmSync(path.join(os.tmpdir(), 'brewflow-e2e-pg'), { recursive: true, force: true });
const pg = new EmbeddedPostgres({ databaseDir: path.join(os.tmpdir(), 'brewflow-e2e-pg'), user: 'brewflow', password: 'brewflow', port: 5433, persistent: false, createPostgresUser: true });
await pg.initialise(); await pg.start(); await pg.createDatabase('brewflow');
const env = { ...process.env, DATABASE_URL: URL_DB, AUTH_SECRET: 'smoke-test-secret-0123456789abcdefghij', APP_URL: BASE, NODE_ENV: 'production', PORT: '3111' };
const pgc = (await import('pg')).default; const c = new pgc.Client({ connectionString: URL_DB }); await c.connect();
await c.query(fs.readFileSync(ROOT + '/prisma/migrations/20261219000000_init/migration.sql', 'utf8')); await c.end();
const seed = spawnSync('npx', ['tsx', 'prisma/seed.ts'], { cwd: ROOT, env, encoding: 'utf8' }); console.log(seed.stdout.split('\n')[0], seed.stderr.slice(0, 300));
const srv = spawn('npx', ['next', 'start', '-p', '3111'], { cwd: ROOT, env, stdio: 'ignore' });
let ok = 0, bad = 0; const check = (n, cond, extra = '') => { cond ? ok++ : bad++; console.log(cond ? '  PASS' : '  FAIL', n, cond ? '' : extra); };
try {
  for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/login'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const sess = (email) => ({ cookie: '', email });
  const call = async (s, path, body, method) => { const r = await fetch(BASE + path, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(s?.cookie ? { cookie: s.cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' }); let j = null; try { j = await r.json(); } catch {} const sc = r.headers.get('set-cookie'); if (sc && s) s.cookie = sc.split(';')[0]; return { status: r.status, j, r }; };
  const login = async (email) => { const s = sess(email); const r = await call(s, '/api/auth/login', { email, password: 'Brew@12345' }); check(`login ${email}`, r.status === 200, JSON.stringify(r.j)); return s; };
  check('unauthenticated API is 401', (await call(null, '/api/menu')).status === 401);
  check('unauthenticated page redirects to /login', (await fetch(BASE + '/pos', { redirect: 'manual' })).status === 307);
  check('wrong password rejected', (await call(sess('x'), '/api/auth/login', { email: 'cashier@demo.cafe', password: 'nope' })).status === 401);
  const cashier = await login('cashier@demo.cafe'), owner = await login('owner@demo.cafe'), barista = await login('barista@demo.cafe'), manager = await login('manager@demo.cafe');
  check('cashier cannot list users', (await call(cashier, '/api/users')).status === 403);
  check('cashier cannot create products', (await call(cashier, '/api/products', { name: 'x' })).status === 403);
  check('barista cannot create orders', (await call(barista, '/api/orders', { items: [] })).status === 403);
  check('barista cannot see reports', (await call(barista, '/api/reports/summary')).status === 403);
  const menu = (await call(cashier, '/api/menu')).j; const latte = menu.products.find((p) => p.sku === 'COF-001'); check('menu loads with modifiers', latte?.groups.length === 5 && latte.variants.length === 3);
  const g = (n) => latte.groups.find((x) => x.name === n); const m = (gn, n) => g(gn).modifiers.find((x) => x.name === n).id;
  const bad1 = await call(cashier, '/api/orders', { type: 'TAKEAWAY', items: [{ productId: latte.id, quantity: 1, modifierIds: [] }] }); check('missing required modifier -> 422', bad1.status === 422, JSON.stringify(bad1.j));
  const reg = await call(cashier, '/api/cash/session', { openingBalance: 50 }); check('open register', reg.status === 200, JSON.stringify(reg.j));
  const items = [{ productId: latte.id, variantId: latte.variants.find((v) => v.name === 'Large').id, quantity: 2, modifierIds: [m('Temperature', 'Iced'), m('Milk', 'Oat Milk'), m('Espresso', 'Double Shot')] }];
  const o = await call(cashier, '/api/orders', { type: 'TAKEAWAY', items, clientRequestId: 'smoke-req-0001' }); check('create order', o.status === 200 && o.j.total > 0, JSON.stringify(o.j));
  check('server price: 2 x (3+1+0.6+0.7) = 10.60 + 10% tax = 11.66', Math.abs(o.j.total - 11.66) < 0.001, String(o.j.total));
  const o2 = await call(cashier, '/api/orders', { type: 'TAKEAWAY', items, clientRequestId: 'smoke-req-0001' }); check('duplicate request id returns same order', o2.j.id === o.j.id && o2.j.duplicate === true);
  const tk = await call(barista, '/api/kds/tickets'); check('barista sees ticket with customisations', tk.j?.length === 1 && /Oat Milk/.test(tk.j[0].items[0].detail), JSON.stringify(tk.j));
  const tid = tk.j[0].id; check('cannot skip ticket states', (await call(barista, `/api/kds/tickets/${tid}`, { status: 'READY' }, 'PATCH')).status === 422);
  for (const s of ['ACCEPTED', 'PREPARING', 'READY', 'SERVED']) check(`ticket -> ${s}`, (await call(barista, `/api/kds/tickets/${tid}`, { status: s }, 'PATCH')).status === 200);
  const pay = await call(cashier, `/api/orders/${o.j.id}/pay`, { payments: [{ method: 'CASH', amount: 11.66, tendered: 20 }] }); check('cash payment', pay.status === 200 && pay.j.paid === true, JSON.stringify(pay.j));
  const pay2 = await call(cashier, `/api/orders/${o.j.id}/pay`, { payments: [{ method: 'CASH', amount: 11.66, tendered: 20 }] }); check('second payment is idempotent (alreadyPaid)', pay2.j.alreadyPaid === true);
  const rc = await call(cashier, `/api/orders/${o.j.id}/receipt`); check('receipt has change 8.34', rc.j?.payments?.[0]?.change === 8.34 && rc.j.total === 11.66, JSON.stringify(rc.j?.payments));
  const inv = await call(manager, '/api/inventory'); const beans = inv.j.rows.find((r) => r.name === 'Coffee beans'); check('stock deducted (beans 20kg -> 19.91)', Math.abs(beans.quantity - 19.91) < 0.0005, String(beans.quantity));
  check('cashier refund needs manager approval', (await call(cashier, `/api/orders/${o.j.id}/refund`, { amount: 1, method: 'CASH', reason: 'test refund' })).status === 403);
  check('cashier refund with wrong PIN rejected', (await call(cashier, `/api/orders/${o.j.id}/refund`, { amount: 1, method: 'CASH', reason: 'test refund', managerPin: '0000' })).status === 403);
  check('cashier refund with manager PIN works', (await call(cashier, `/api/orders/${o.j.id}/refund`, { amount: 1, method: 'CASH', reason: 'test refund', managerPin: '1234' })).status === 200);
  check('large discount needs PIN', (await call(cashier, '/api/orders', { type: 'TAKEAWAY', discountType: 'PERCENT', discountValue: 50, items })).status === 403);
  // QR flow
  const tables = (await call(cashier, '/api/tables')).j; const t1 = tables.find((t) => t.label === '3'); const qr = await call(cashier, `/api/tables/${t1.id}/qr`); check('table QR generated', qr.j.dataUrl?.startsWith('data:image/png') && qr.j.url.includes('/t/'));
  const token = qr.j.url.split('/t/')[1]; const pm = await call(null, `/api/public/table/${token}`); check('public QR menu (no login)', pm.status === 200 && pm.j.products.length > 3 && !JSON.stringify(pm.j).includes('costPrice'));
  const qo = await call(null, `/api/public/table/${token}/order`, { clientRequestId: 'qr-smoke-0001', items: [{ productId: latte.id, quantity: 1, variantId: latte.variants[0].id, modifierIds: [m('Temperature', 'Hot')], discountType: 'PERCENT', discountValue: 90 }] });
  check('QR order accepted and customer cannot set discount', qo.status === 200 && qo.j.needsApproval === true && Math.abs(qo.j.total - 3.3) < 0.001, JSON.stringify(qo.j));
  check('QR order not in kitchen until approved', (await call(barista, '/api/kds/tickets')).j.length === 0);
  const st = await call(null, `/api/public/order/${qo.j.orderToken}`); check('customer sees own order status', st.j.stage === 'WAITING_APPROVAL');
  check('forged order token -> 404', (await call(null, '/api/public/order/00000000-0000-0000-0000-000000000000')).status === 404);
  const list = (await call(cashier, '/api/orders?status=OPEN')).j; const qid = list.find((x) => x.source === 'QR').id; check('cashier approves QR order', (await call(cashier, `/api/orders/${qid}/approve`, { approve: true })).status === 200);
  check('approved QR order reaches barista', (await call(barista, '/api/kds/tickets')).j.length === 1);
  check('customer can request bill', (await call(null, `/api/public/order/${qo.j.orderToken}/request`, { kind: 'bill' })).status === 200);
  // KHQR never auto-verified
  const o3 = await call(cashier, '/api/orders', { type: 'TAKEAWAY', items: [{ productId: menu.products.find((p) => p.sku === 'BAK-001').id, quantity: 1, modifierIds: [] }] });
  const kp = await call(cashier, `/api/orders/${o3.j.id}/pay`, { payments: [{ method: 'KHQR', amount: o3.j.total, reference: 'KH123' }] }); check('KHQR stays pending', kp.j.paid === false);
  const od = (await call(cashier, `/api/orders/${o3.j.id}`)).j; const pid = od.payments[0].id; check('cashier cannot verify payment', (await call(cashier, `/api/payments/${pid}/verify`, { ok: true })).status === 403);
  check('manager verifies payment', (await call(manager, `/api/payments/${pid}/verify`, { ok: true })).j.paid === true);
  // reports & cash close
  const rep = await call(owner, '/api/reports/summary?all=1'); check('owner report from real sales', rep.j.totals.orders === 2 && rep.j.totals.refunds === 1 && rep.j.totals.grossProfit > 0, JSON.stringify(rep.j.totals));
  const csv = await fetch(BASE + '/api/reports/export?type=sales', { headers: { cookie: owner.cookie } }); check('CSV export', csv.status === 200 && (await csv.text()).includes('Invoice,Date'));
  check('cashier cannot export reports', (await call(cashier, '/api/reports/export?type=sales')).status === 403);
  const cl = await call(cashier, '/api/cash/session/close', { countedCash: 100 }); check('close register reports discrepancy', cl.status === 200 && typeof cl.j.discrepancy === 'number', JSON.stringify(cl.j));
  const sa = await login('admin@brewflow.app'); check('super admin sees platform businesses', (await call(sa, '/api/platform/businesses')).j.length === 1); check('owner cannot access platform', (await call(owner, '/api/platform/businesses')).status === 403);
  const sync = await call(cashier, '/api/cash/session', { openingBalance: 20 }); await call(cashier, '/api/sync', { sales: [{ order: { type: 'TAKEAWAY', clientRequestId: 'offline-sale-0001', items: [{ productId: menu.products.find((p) => p.sku === 'SNK-001').id, quantity: 2, modifierIds: [] }] }, payments: [{ method: 'CASH', amount: 1.76, tendered: 2 }] }] });
  const s2 = await call(cashier, '/api/sync', { sales: [{ order: { type: 'TAKEAWAY', clientRequestId: 'offline-sale-0001', items: [{ productId: menu.products.find((p) => p.sku === 'SNK-001').id, quantity: 2, modifierIds: [] }] }, payments: [{ method: 'CASH', amount: 1.76, tendered: 2 }] }] });
  check('offline sync is idempotent', s2.j.results[0].status === 'duplicate', JSON.stringify(s2.j));
  const page = await fetch(BASE + `/t/${token}`); check('QR page renders', page.status === 200);
} catch (e) { console.log('SMOKE ERROR', e); bad++; }
console.log(`\n${ok} passed, ${bad} failed`); srv.kill(); await pg.stop(); process.exit(bad ? 1 : 0);
