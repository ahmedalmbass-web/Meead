# Meead — Authentication & Discovery UX Upgrade

## What changed
- Rebuilt the account modal with a calmer, premium layout while retaining Meead emerald/ivory/gold identity.
- Restyled sign-in and account creation forms, labels, focus states, buttons, modal entrance, and mobile sizing.
- Reworked password recovery into three clear stages: email → six-digit verification → new password.
- Added six visual OTP cells backed by one accessible input, supporting numeric keyboard, browser one-time-code autofill, paste, focus state, and screen-reader labeling.
- Added verified green state, invalid red state with a restrained shake, resend cooldown, and password confirmation.
- Added a backend verify-reset-code action so the user cannot reach the new-password screen until the code is actually checked by the server. Existing reset-password validation remains authoritative.
- Refined the hero search into a clear discovery surface and improved category cards and responsive grid.

## Important implementation note
The OTP cells are a visual segmented control backed by a single real input. This is intentional: it keeps six separate boxes visually while preserving one-time-code autofill and paste behavior more reliably than six independent maxlength=1 inputs.

## Preserved
- Existing API paths and booking/search behavior.
- Existing account roles and registration fields.
- Existing password-reset email delivery and password hashing.
- Existing brand colors: emerald, ivory, and muted gold.

## Validation
Run JavaScript syntax checks and inspect the final archive before deployment. A real email-delivery and end-to-end browser test still needs to be performed on the deployed Netlify environment.
