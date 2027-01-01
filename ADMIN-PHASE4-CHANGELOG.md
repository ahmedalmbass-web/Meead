# Meead — Phase 4: Admin Dashboard

## Scope delivered

- Preserved the existing administration dashboard and its current sections/features.
- Added a dedicated **Market Orders** section with live data from the existing `marketplace_orders` table.
- Added a protected Netlify Function `admin-market-orders` for listing and moderating marketplace orders.
- The endpoint verifies the signed-in user against the database (`role = admin` and `is_active = 1`); it does not trust the role embedded in the browser or JWT alone.
- Added status filtering and text search in the dashboard.
- Admin moderation follows the existing order lifecycle: `pending → accepted/rejected/cancelled`, and `accepted → completed/cancelled`.
- Every status change notifies both the customer and the store owner and writes an entry to `admin_activity_logs`.
- No database migration was required; the feature uses the existing marketplace order, notification, and admin activity tables.

## Existing administration features retained

- Platform statistics and charts.
- Customer and provider-account management.
- Business/service management.
- Booking review, intervention, and status history.
- Marketplace product moderation.
- Reviews moderation.
- Date-range reports and search analytics.
- Administrative activity log.

## Intentionally not fabricated

There is no existing complaint/ticket workflow or general platform-settings model in the current database/API. This phase does not add decorative controls for those areas. A real support/complaints workflow and configurable system settings require their own data model and operational rules.

## Verification

- `node --check` on the new endpoint and updated dashboard script.
- `npm run check` passed: 55 JavaScript files and 10 HTML pages.
- Runtime/database integration against the live Turso account and live Netlify deployment has not been performed in this environment.
- Added safe deletion guards for users and businesses that have marketplace orders: the admin is asked to deactivate/unpublish instead of breaking foreign-key integrity or deleting order history.
