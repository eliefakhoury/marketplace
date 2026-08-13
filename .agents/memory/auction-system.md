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
