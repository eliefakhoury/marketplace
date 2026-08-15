---
name: Deploy readiness lessons
description: What broke when preparing the monorepo for production publish, and rules to keep it deployable
---
- The dev servers (tsx, vite dev) never typecheck, so type errors silently accumulate and only surface in `pnpm run build`. Run the root build before any deploy milestone.
- Marketplace production serving is `vite preview` (run process), NOT static — required because the seo-bot OG plugin lives in the vite server. Do not switch it back to `serve = "static"` or social previews die in prod.
- seo-bot-plugin resolves its production origin from `REPLIT_DOMAINS` at startup (fallback automoto.ci) — in a deployment that var holds the real prod domain; in dev it holds the .replit.dev domain.
- Vite configs (marketplace, mockup-sandbox) require PORT/BASE_PATH but `vite build` never binds a port — they fall back to placeholders when `process.argv` includes "build". Keep that guard when editing the configs.
- Mobile `scripts/build.js` Metro health check must verify the response is really Metro (`packager-status:running`); port 8081 is occupied locally by mockup-sandbox, so it falls back to port 8790 when occupied by another service.
- notification_type Postgres enum was missing values the code inserted ('listing_published', 'system', 'booking_request') and createNotification swallows insert errors → silent no-ops. Added to dev DB + drizzle schema; **production DB still needs these enum values** — publishing's schema sync should apply them, but verify the three notification writes after first prod deploy.
- findListingById returns a wrapper `{ listing, seller, dealer, savedCount }`, not a listing row — always use `.listing` for row fields; an `as any` on the wrapper hid an ownership-check bug.
