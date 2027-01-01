# Meead — Phase 5 Security Hardening

## Implemented
- Added baseline response security headers at the Netlify site edge: MIME sniffing protection, clickjacking protection, strict referrer policy, restricted browser permissions, HSTS, and cross-origin isolation policies.
- Removed wildcard `Access-Control-Allow-Origin: *` from Netlify Functions. The frontend calls the API on the same origin; cross-origin browser access is no longer explicitly enabled.
- Fixed two unsafe DOM rendering paths: customer avatar URLs are now applied through DOM properties only after HTTPS validation, and provider location text is rendered with text nodes rather than interpolated HTML.
- Extended `npm run check` to fail if wildcard CORS is reintroduced or baseline security headers are removed.
- Existing password hashing, JWT verification, database-backed active-account/role checks in administrative endpoints, prepared SQL statements, and rate limiting remain in place.

## Important limitations / deployment checks
- Authentication tokens are currently stored in localStorage. This is compatible with the existing application but means a successful same-origin XSS could expose a token. Migrating to HttpOnly Secure SameSite cookies requires a coordinated authentication and frontend change and should be handled separately rather than silently invalidating existing sessions.
- The current frontend contains inline scripts/styles, so a strict Content-Security-Policy was not imposed because it could break existing pages. A nonce/hash-based CSP requires refactoring those pages first.
- Confirm the production site is served only over HTTPS and set a canonical `SITE_URL` if a future explicit origin allow-list is introduced.
- Live penetration testing, Netlify deployment verification, and Turso production testing were not available in this local build.
