# Lumen Live implementation outcomes

## Original live discovery experience
- [x] Build an original, non-branded live creator discovery homepage with distinctive Lumen Live branding, dark editorial styling, responsive layout, and polished hierarchy.
- [x] Include a featured live room with a prominent stream preview, creator identity, viewer count, and primary room action.
- [x] Include a browseable creator card collection showing live status, thumbnail treatment, creator name, category, viewer count, and engagement cues.

## Discovery interactions
- [x] Add category filtering that narrows the visible creator cards by content theme.
- [x] Add search interaction that filters creators or rooms by name and topic.

## Room interaction prototype
- [x] Add a lightweight room UI prototype with room header, stream area, chat/activity panel, reactions, and engagement controls.
- [x] Keep all content original and use fictional creators, rooms, copy, and visual treatments rather than Stripchat branding or proprietary assets.

## Authentication, wallet, and tipping
- [x] Add real Manus OAuth authentication with logged-out, logged-in, and logout states using the existing session contract.
- [x] Add a durable token wallet with a visible balance and transaction history for the authenticated user.
- [x] Add protected tipping transactions that validate the amount, prevent overspending, deduct tokens atomically, and record the creator/room context.
- [x] Add creator-facing tip activity in the room UI and clear login prompts for protected actions.
- [x] Keep token purchasing separate from the internal wallet ledger; do not imply real-money top-ups without a payment integration.

## Manual PayID token purchasing
- [x] Add PayID token packs with AUD pricing and a unique payment reference for every purchase request.
- [x] Add a protected purchase-order history showing pending, approved, and rejected transfer requests.
- [x] Add an admin-only verification panel that approves or rejects PayID transfers and credits approved tokens exactly once.
- [x] Keep the PayID recipient configurable through PAYID_RECIPIENT and never direct users to a placeholder payment address.

## PayID review lifecycle hardening
- [x] Give each new PayID order a bounded 24-hour review window and mark stale pending or under-review orders as expired with an immutable audit action.
- [x] Let an admin claim a pending order into under_review before approval or rejection, prevent another admin from acting on a claimed order, and preserve request IDs in the audit trail.
- [x] Serve the admin verification queue with server-side pagination and expose lifecycle states including pending, under_review, approved, rejected, and expired.
- [x] Backfill expiry timestamps for legacy orders from their creation time so the lifecycle rules remain safe after migration.

## Creator live-stream studio MVP
- [x] Add a creator-facing Go live studio with camera and microphone permission flow, mirrored browser preview, device toggles, stream title, and category selection.
- [x] Add local broadcast lifecycle controls so a creator can enter a live state and end the broadcast cleanly with media tracks released.
- [x] Clearly identify that this stage provides browser capture and studio state only; public multi-viewer video delivery requires the next WebRTC or streaming-provider integration.

## Streaming provider adapter
- [x] Define a provider-neutral adapter for creating broadcasts, issuing publisher/viewer tokens, and ending broadcasts without exposing provider secrets.
- [x] Add a concrete LiveKit Cloud implementation using server-only credentials, room metadata, bounded room timeouts, and role-scoped short-lived tokens.
- [x] Keep the adapter disabled until `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` are configured as server-side secrets.
- [x] Connect the adapter to durable live-session and broadcast records with append-only lifecycle events, transactional creator state transitions, request-idempotent creation/end operations, and protected creator procedures.
- [ ] Add provider-token endpoints, webhook reconciliation, and real viewer playback.
