# Meead — Notifications Page Update

## What changed
- Added `notifications.html` as a dedicated, responsive notifications page.
- Updated the shared notification bell in `js/notifications-ui.js` so it opens the dedicated page rather than only toggling a small dropdown.
- Reused the existing authenticated `/.netlify/functions/notifications` endpoint and existing notification records.
- Added all/unread filtering, unread and total counters, mark-all-as-read, keyboard-accessible notification rows, and navigation to the related page when an item is opened.
- Kept the existing unread badge, polling, toast API, and per-user notification fetch behavior.
- Added a sign-in prompt when the page is opened without an authenticated session.

## Safety / compatibility
- No database schema or migration changes.
- No changes to booking, payment, authentication, or admin/provider business logic.
- The existing API scopes notification reads and updates by the authenticated user ID; the page uses that same API and does not accept a user ID from the browser.
- Notifications are not shared across accounts or roles.

## Verification
- Ran `node --check` across all JavaScript files under `js/` and `netlify/` successfully.
- Verified the generated ZIP archive integrity.
- A live deployment and authenticated multi-role browser test against Turso/Netlify have not been performed in this environment.
