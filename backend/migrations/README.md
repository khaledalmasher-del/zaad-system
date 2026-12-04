# PostgreSQL migrations

Keep schema changes in ordered SQL migration pairs:

- `<version>_<description>.up.sql` applies the change.
- `<version>_<description>.down.sql` rolls it back.

Use additive changes that preserve the existing `stores` and `orders` data. This scaffold does not apply or execute any database migrations.

The initial commerce schema creates compatible `stores` and `orders` base
tables only when they do not already exist, then adds normalized tables
alongside the legacy fields. New `orders` relationships are nullable so
existing API writes and records remain valid during gradual adoption. Its
rollback intentionally retains the compatibility `stores` and `orders`
tables to avoid deleting legacy data. Apply each migration transactionally.
Financial writes (payments, wallet balances, commissions, and settlements)
must also be performed in application transactions, locking the affected
wallet/settlement rows to prevent double-spending or duplicate settlement.

Authentication is introduced by `0002_auth_sessions`. Public account creation
is customer-only. Restaurant and captain applications are stored separately
and only receive their operational role/profile after an administrator or
manager approves them. The initial administrator is provisioned out-of-band
with `npm run auth:bootstrap-admin`; never expose an admin-registration route.

`0003_business_onboarding` adds private application-document metadata,
per-branch weekly hours, and an operating delivery radius. Uploaded files are
stored outside the public web root under `APPLICATION_UPLOAD_DIR` (default
`backend/var/private-uploads`) and are served only through reviewer-authorized
API routes. Production deployments must configure a persistent, access-
restricted volume for this directory and back it up with the database.
Restaurant approvals require the commercial registration, owner identity, and
at least one restaurant photo. Captain approvals require identity and driving
license documents, plus vehicle registration for cars and motorcycles.

`0004_customer_ordering` adds restaurant types, configurable branch prep time,
order taxes/promotions/ETA, item notes, and the explicit order-state constraint.
Configure `ORDER_TAX_RATE_PERCENT` for the deployment; it defaults to `0` until
the applicable tax rate is confirmed. Coupons and delivery zones are validated
and redeemed transactionally at checkout. The customer API now uses
`GET /api/v1/catalog/restaurants` and
`GET /api/v1/catalog/restaurants/:restaurantId/menu?branchId=...` for browsing,
`/api/v1/addresses` for saved delivery addresses, and `POST /api/v1/orders/quote`
to preview server-calculated totals. `POST /api/v1/orders` recalculates those
totals in a database transaction and accepts product/option IDs, quantity,
address, coupon, and notes—not a client-supplied price. Online card processing
is not enabled; checkout currently creates cash-on-delivery payment records.
Customers can list/track, cancel only while `pending`, and reorder their own
orders. Captains can post active-order coordinates to
`PATCH /api/v1/orders/:id/location`.

`0005_restaurant_operations` adds optional product stock counts, actual prep
time and rejection details to orders, completion timestamps, restaurant review
replies, and saved quick-reply templates. Restaurant accounts can operate only
their own data through `/api/v1/restaurant`: dashboard statistics, branch
opening state and weekly schedule, product/category and stock management,
review replies, quick replies, and unread new-order notifications. Stock is
checked and decremented transactionally when the restaurant accepts an order;
rejecting an accepted order restores any tracked stock. Leaving a product's
inventory quantity empty means its stock is unlimited.

The restaurant Flutter app refreshes orders and consumes unread notifications
every eight seconds while open, with an in-app alert and sound. This is
foreground polling, not a background push service; production push delivery
still requires configuring a provider such as FCM/APNs. Order printing opens
the platform print dialog with a generated receipt PDF.

Set `AUTH_JWT_SECRET` and `AUTH_OTP_PEPPER` to independent random secrets of
at least 32 characters. SMS and email OTP delivery use the configured
`SMS_API_URL`/`SMS_API_KEY` and `EMAIL_API_URL`/`EMAIL_API_KEY` HTTP adapters.
Each adapter receives a JSON POST with `{ "to", "code", "purpose" }` and must
return a 2xx response. The application does not log or return OTP values.
Without a configured adapter, OTP requests return an explicit configuration
error. Configure the portals' `NEXT_PUBLIC_API_BASE_URL` and the admin
server's `ZAAD_API_BASE_URL` to point to the API.

The matching `.down.sql` file removes the new commerce tables and `orders`
columns introduced by its `.up.sql` file. This removes data stored in those
tables and columns. Back up production data and verify the rollback impact
before applying it.
