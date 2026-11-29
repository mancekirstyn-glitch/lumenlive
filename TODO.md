# Lumen Live implementation outcomes

## Original live discovery experience
- [ ] Build an original, non-branded live creator discovery homepage with distinctive Lumen Live branding, dark editorial styling, responsive layout, and polished hierarchy.
- [ ] Include a featured live room with a prominent stream preview, creator identity, viewer count, and primary room action.
- [ ] Include a browseable creator card collection showing live status, thumbnail treatment, creator name, category, viewer count, and engagement cues.

## Discovery interactions
- [ ] Add category filtering that narrows the visible creator cards by content theme.
- [ ] Add search interaction that filters creators or rooms by name and topic.

## Room interaction prototype
- [ ] Add a lightweight room UI prototype with room header, stream area, chat/activity panel, reactions, and engagement controls.
- [ ] Keep all content original and use fictional creators, rooms, copy, and visual treatments rather than Stripchat branding or proprietary assets.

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
