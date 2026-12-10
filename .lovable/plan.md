# The Lost & Found Detective

## Goal
Turn the blank home page into a campus lost-and-found service. Public visitors can report lost or found property and track a case without making an account; administrators use a separate protected portal.

## Build
1. **Private data foundation:** Add private report, image, match, verification, audit, and request-limit records; create a private image bucket. Issue a random case reference and a separate high-entropy tracking token, store only the token hash, authorize tracking server-side, and throttle public requests.
2. **Public reporting and tracking:** Build a complete report flow with optional labeled views (front, back, left, right, top, bottom, interior, close-ups), real image previews/replacement/removal, drag-and-drop, supported camera capture, upload feedback, and private contact collection. Build tracking by reference plus token, with case, match, verification, and recovery status.
3. **Visual analysis and matching:** Use the configured AI Gateway for per-photo observations and a combined structured fingerprint; preserve unknowns, report missing angles, and flag conflicting evidence. Compare available image evidence and the requested description/category/location/time/distinctive-feature signals, account for missing evidence, and explain each candidate. Do not invent photographs, characteristics, or proof of ownership.
4. **Ownership and administration:** Add private verification questions and answers, event history, authorized handover confirmation, and a separate Supabase-authenticated administrator portal with a protected role table. No public login or registration.
5. **Verification:** Add focused tests for token privacy, input limits, and score normalization; verify the public flows and responsive presentation. Do not claim the requested ten-photo, two-party handover scenario was completed without genuine photographs and an authorized administrator account.

## Technical approach
Use TanStack Start server functions for app-internal work, the existing Supabase service-role client only inside authorized server handlers, and private Storage for images. Public reports and contact details never receive direct browser database access. Administrator authorization uses Supabase Auth plus a separate database role, not client-side state. Use the Lovable AI Gateway SDK and its supported image/embedding models; keep AI requests on the server and never treat an AI score as ownership proof.

## Assumptions
The audience is one campus community, as the brief mentions campus locations. The public product name is “The Lost & Found Detective.” Campus identity remains neutral until supplied. Tracking-page notifications are the initial private notification channel; email/SMS delivery and lost-token recovery require a verified contact service/configuration. Initial administrator provisioning will be documented if no administrator account is already assigned.
