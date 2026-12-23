# API reference

All endpoints return JSON. Errors: `{ "error": "message", "issues"?: [...] }` with 400 validation, 401 unauthenticated, 403 forbidden/needs manager PIN, 404, 409 duplicate, 422 business rule, 429 rate limited.
Authenticated routes use the `bf_session` cookie. Owners may send `x-branch-id` (or `?branchId=`) to act on another branch. Permission names are defined in `src/lib/rbac.ts`.

## Auth
`POST /api/auth/login {email,password}` · `POST /api/auth/logout` · `GET /api/auth/me`

## Menu (perm `menu.read` / `menu.manage`)
`GET /api/menu` (branch-aware, effective prices) · `GET|POST /api/categories` · `PATCH|DELETE /api/categories/:id` · `GET|POST /api/products` · `GET|PATCH|DELETE /api/products/:id` · `PUT /api/products/:id/branch {price?,available}` · `GET|PUT /api/products/:id/recipe` (returns cost & margin) · `GET|POST /api/modifier-groups` · `PUT /api/modifier-groups/:id` · `POST /api/uploads` (multipart `file`)

## Orders & payments
`GET /api/orders?status=&from=&tableId=` · `POST /api/orders` (`order.create`; body: type, tableId, customerId, items[{productId,variantId,quantity,modifierIds,notes,discount*}], discount*, pointsToRedeem, hold, clientRequestId, managerPin)
`GET|PATCH /api/orders/:id` (PATCH adds items) · `DELETE /api/orders/:id/items/:itemId` · `POST /api/orders/:id/{pay,hold,resume,cancel,refund,approve,transfer,split,merge,move}` · `GET|POST /api/orders/:id/receipt` (POST creates a public receipt link) · `POST /api/payments/:id/verify {ok}` (`payment.verify`)
`POST /api/sync {sales:[{order,payments?}]}` offline replay → per-sale `synced|duplicate|conflict|error`

## Tables, KDS
`GET|POST /api/tables` · `PATCH|DELETE /api/tables/:id` · `GET /api/tables/:id/qr` · `GET /api/kds/tickets?station=` · `PATCH /api/kds/tickets/:id {status}` · `PATCH /api/kds/items/:id {ready}` · `GET /api/kds/stream` (SSE)

## Inventory & purchasing
`GET|POST /api/ingredients` · `PATCH /api/ingredients/:id` · `GET /api/inventory[?all=1]` · `POST /api/inventory/adjust {ingredientId,type:RECEIVE|WASTE|ADJUSTMENT|COUNT,quantity,reason,unitCost?,batchNo?,expiresAt?}` · `GET /api/inventory/movements` · `POST /api/inventory/transfer` · `GET|POST /api/suppliers` · `GET|POST /api/purchase-orders` · `POST /api/purchase-orders/:id/receive`

## Customers, staff, cash, reports
`GET|POST /api/customers` · `GET|PATCH|POST /api/customers/:id` (POST = manual points/credit adjustment, manager) · `GET|POST /api/users` · `PATCH /api/users/:id` · `GET|POST /api/shifts` · `GET|POST /api/cash/session` · `POST /api/cash/session/close` · `GET /api/cash/sessions` · `GET|POST /api/expenses` · `GET|PATCH /api/notifications` · `GET|PATCH /api/settings` · `GET|POST /api/branches` · `PATCH /api/branches/:id`
`GET /api/reports/summary?from=YYYY-MM-DD&to=&all=1` · `GET /api/reports/export?type=sales|items|inventory&from=&to=` (CSV)

## Public (no login, rate limited)
`GET /api/public/table/:qrToken` · `POST /api/public/table/:qrToken/order` · `GET /api/public/order/:orderToken` · `POST /api/public/order/:orderToken/request {kind:assist|bill}` · `GET /api/public/receipt/:token`

## Platform (SUPER_ADMIN)
`GET|POST|PATCH /api/platform/businesses`
