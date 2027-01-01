# Meead — Support & Complaints Center

## Added
- Authenticated customer/provider support page (`support.html`).
- Ticket creation with category, title, description, and optional PNG/JPEG/WebP image attachment (max 500 KB).
- Ticket conversation, replies, status visibility, and ticket history.
- Admin dashboard section for searching/filtering tickets, reviewing conversations, changing status/priority, assigning to the acting admin, and replying.
- Notifications to administrators on new tickets/customer replies and to ticket owners on admin replies/status changes.
- Admin audit log entries for ticket updates.
- Rate limits: 5 ticket creations and 25 replies per 15-minute window per account/IP pair.
- Additive schema creation in `netlify/lib/schema-ensure.js` and full DDL in `schema.sql`.

## Database tables
- `support_tickets`: ticket ownership, category, priority, status, assignment and timestamps.
- `support_messages`: conversation messages and optional image attachment data.
- `support_ticket_history`: immutable status/priority/assignment history.
- `rate_limits`: used by the existing rate-limit helper and ensured for deployments where it was not previously present.

## Status values
`new`, `in_progress`, `waiting_user`, `resolved`, `closed`.

## Security
- Every API request requires a valid bearer token.
- Role and active status are loaded from `users` on the server; the JWT role is not trusted.
- Non-admin users can only read/reply to tickets they own.
- Admin-only listing and ticket updates are enforced server-side.
- SQL uses bound parameters; request fields and attachments are validated.
- Ticket ownership uses `ON DELETE RESTRICT` to preserve support history.

## Verification
- JavaScript syntax checks passed.
- `npm run check` passed.
- `schema.sql` executed twice successfully in an in-memory SQLite database; support tables were present.
- HTML IDs were checked for duplicates.
- Live Turso/Netlify deployment and authenticated browser flows were not tested in this environment.
