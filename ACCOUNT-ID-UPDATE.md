# Meead — Automatic unique account ID

- Every authenticated user object now includes `account_id` in the form `MYD-00000001`.
- The ID is derived from the existing `users.id` primary key, which is automatically assigned by the database and unique.
- The identifier is stable for the lifetime of the account and is not based on a name, phone number, or email address.
- Existing accounts receive the same identifier automatically when their user data is returned by the authentication API; no user re-registration or database migration is required.
- The account UI prefers the server-provided `account_id` and retains a compatibility fallback for older cached sessions.
