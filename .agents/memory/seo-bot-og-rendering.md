---
name: SEO bot OG rendering
description: How social-crawler previews are served for dealer storefronts and the security rules around it
---
Social preview bots (WhatsApp/Facebook/Twitter/etc.) get server-rendered OG HTML for `/dealers/:idOrSlug/storefront` via a Vite plugin (`artifacts/marketplace/seo-bot-plugin.ts`, hooks both `configureServer` and `configurePreviewServer`, registered first in vite.config.ts plugins).

Rules:
- **Never derive fetch/canonical origins from request headers** (X-Forwarded-Host is attacker-controlled → SSRF + cache poisoning). Origins are fixed constants: prod `https://automoto.ci` (same as sitemap), dev `http://127.0.0.1:80` (platform proxy fronting SPA + API).
- UA-dependent responses must be `Cache-Control: no-store` + `Vary: User-Agent`, or shared caches can serve the stripped bot page to real browsers.
- Googlebot deliberately excluded from the bot regex — it renders JS; intercepting it risks cloaking heuristics.
- Dealer data comes from public `GET /api/dealers/:idOrSlug`; 404/any failure falls through to the SPA.
- Prod domain `https://automoto.ci` is hardcoded here AND in api-server sitemap/robots (`artifacts/api-server/src/app.ts`) — update all if the domain changes.
