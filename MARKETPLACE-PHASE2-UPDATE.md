# Meead — Marketplace Phase 2

## Implemented
- Kept the existing marketplace product listing, search, category filtering, product details, provider product submission and admin review workflow.
- Added product-level favorites backed by `marketplace_product_favorites`; favorites are scoped to the authenticated account.
- Added purchase request creation backed by `marketplace_orders`, with quantity, buyer contact details, delivery address, notes, and a price/currency snapshot.
- Added a shared `market-orders.html` page: customers can review/cancel pending requests; providers can review incoming requests, accept/reject pending requests, and mark accepted requests completed.
- Added notifications to the provider when a purchase request arrives and to the other party when its status changes.
- Added additive schema setup to `schema-ensure.js`, plus matching SQL in `schema.sql` and `migration_v2.sql`.
- Added navigation shortcuts from the marketplace and provider product dashboard.

## Security and validation
- All order and favorite operations require a valid signed-in session.
- Customer identity is taken from the verified token, never from a client-supplied user ID.
- Provider order visibility and updates are scoped to provider records owned by the authenticated provider account.
- Product availability and provider publication are checked on the server before order creation.
- Request fields, quantity, phone, address, notes and status transitions are validated server-side.
- SQL values use parameterized statements; no client-provided role or owner ID is trusted.
- Existing tables and data are preserved; new tables are created with `IF NOT EXISTS`.

## Verification performed
- `node --check` passed for JavaScript files under `js/` and `netlify/`.
- `npm run check` passed: 53 JavaScript files and 9 HTML pages.
- `schema.sql` executed successfully in an in-memory SQLite database; marketplace tables were confirmed.
- Live Netlify/Turso integration and real multi-account order workflow have not been tested in this environment.
