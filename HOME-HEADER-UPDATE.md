# Meead — Home header update (Phase 1, change 2)

## What changed
- Added a personalized greeting strip below the existing site header.
- Greeting changes according to local time and displays the authenticated user's actual name when available.
- Avatar uses the first character of the authenticated user's name; guests see the Meead initial.
- Added a notifications shortcut to the existing `notifications.html` page.
- The red unread indicator is driven by the existing `MeeadNotifications` unread count event; it is not a fabricated count.
- Profile/avatar action opens the existing account login flow.
- Uses the existing Meead emerald, gold, ivory palette and IBM Plex Sans Arabic typography.

## Preserved
- Existing hero, search, categories, provider discovery, booking flows, authentication, notifications API, payment proof, and dashboards.
- No database schema or server function changes.

## Checks
- JavaScript syntax checked for the new home header script and existing dependent scripts.
- HTML duplicate IDs checked.
- ZIP integrity checked.
- Live Netlify and Turso integration not tested in this environment.
