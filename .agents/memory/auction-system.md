---
name: Auction system
description: Full auction feature — DB tables, scheduler, API routes, frontend pages, and integrations into existing pages.
---

## Tables
- `auctions` — main auction record; status enum: draft/scheduled/live/ended/cancelled; columns: listingId, sellerId, startingBid, reservePrice (nullable), currentBid, currentBidderId, incrementMin (default 50000 FCFA), startsAt, endsAt, winnerId, winnerNotifiedAt, extensionCount
- `auction_bids` — individual bids; columns: auctionId, userId, amount, isAutoBid, maxAutoBid (secret ceiling for auto-bidding)
- `auction_watchers` — composite PK (auctionId, userId); used for outbid notifications

## Scheduler
`artifacts/api-server/src/lib/auctionScheduler.ts` — runs every 30s via `startAuctionScheduler()` called from app.ts
- scheduled → live when startsAt ≤ now
- live → ended when endsAt ≤ now; sets winnerId if reserve met; sends WhatsApp to winner + seller

## Anti-sniping
If a bid arrives with <2 min left AND extensionCount < 5: extend endsAt by 2 min, increment extensionCount. This logic lives in the POST /auctions/:id/bid handler.

## Auto-bid
Store maxAutoBid on the bid row. When someone bids, check if the previous top bidder had a maxAutoBid above the new amount — if so, auto-counter with isAutoBid=true bid.

## API routes
All under `/api/auctions` in `artifacts/api-server/src/routes/auctions.ts`:
- GET /auctions — paginated browse (status filter: live,scheduled,ended)
- GET /auctions/my — seller's own auctions (auth)
- GET /auctions/:id — full detail with masked bid history (bidderLabel: "Enchérisseur #N"), timeLeftMs, userHighestBid, isWatching
- POST /auctions — create (listingId must belong to user, status live, startingBid ≥ 100000)
- PATCH /auctions/:id — update draft/scheduled only, no bids
- DELETE /auctions/:id — cancel (409 if live with bids)
- POST /auctions/:id/bid — place bid with anti-sniping + auto-bid
- POST /auctions/:id/watch — toggle watch
- GET /admin/auctions — admin view
- PATCH /admin/auctions/:id — admin status override

## Frontend pages
- `/encheres` — AuctionBrowsePage: grid with live countdown, status tabs (En cours/À venir/Terminées), polls every 15s
- `/encheres/:id` — AuctionDetailPage: two-column layout, live countdown, bid form with auto-bid toggle, watch button, masked bid history, winner banner

## Integrations into existing pages
- **SellPage**: auction toggle after listing_type; fields: startingBid, reservePrice, duration (24/48/72/168h), start time
- **ListingCard**: 🔨 ENCHÈRE badge when auctionStatus='live'; shows current bid and static time remaining
- **AccountPage**: "Mes enchères" tab for sellers (fetches /api/auctions/my)
- **AdminPage**: "🔨 Enchères" tab section with AuctionsAdminPanel component

## Why
Reserve price bid identity is never exposed — bid history masks all bidders as "Enchérisseur #N" except isYours flag for the current user.


## Race-safe finalization (added 2026-08-15)
- **Rule:** auction close and bid acceptance must be mutually exclusive via conditional UPDATEs, never read-then-write.
- Close: `UPDATE ... SET status='ended', winner_id=CASE(reserve check) WHERE id AND status='live' AND ends_at<=now() RETURNING` — no row = another instance claimed it or a late bid extended endsAt; skip all side effects (notifications, conversation, messages).
- Bid: conditional UPDATE guarded by `status='live' AND ends_at>now() AND current_bid = <value read>` (isNull when no bid yet); no row → 409 "actualisez et réessayez". Insert the auction_bids row only AFTER the claim succeeds.
- Winner conversation: participant/sender must be the LISTING owner (listings.user_id), not auctions.seller_id — a staff member may have created the auction and wouldn't be a participant of an existing (listing, buyer) conversation.
- **Why:** duplicate scheduler instances double-send notifications; last-second bids can desync winner_id from current_bid.

## Relaunch + dealer messagerie (2026-08-15)
- Relaunch endpoint uses `pg_advisory_xact_lock(874001, listingId)` inside a transaction to make duplicate-check + insert atomic; concurrent relaunches → one 201, one 409.
- Dealer pro-space replies (POST /dealers/:id/conversations/:convId/messages) must mirror the normal messaging endpoint: bilateral block check via blocksTable + buyer in-app notification (awaited) + push respecting prefs.messages. Sender is conversation.sellerId (dealership voice).
- Bid endpoint returns 201 (not 200) on success — tests must expect 201.
- Concurrency tests live in src/__tests__/auction-concurrency.test.ts (8 tests): bid races, duplicate closeAuction, close-vs-late-bid, blocked buyer, cross-dealer denial, concurrent relaunch.
