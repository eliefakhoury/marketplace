---
name: Dealer portal shell architecture
description: How the three routing shells are split in App.tsx, and what belongs in each.
---

## Rule
`/dealer/dashboard` and `/dealer/marketplace` **must** render inside `DealerShell` — no AutoMoto Navbar or Footer. They are a standalone portal for dealer admins.

`/account` (Mon compte) renders inside `MarketplaceShell` WITH the Navbar — it is the personal user account page, not a dealer management tool.

`/dealers/:id/storefront` and dealer-vitrine listing detail URLs render inside `StorefrontShell` — also no Navbar (customer-facing iframe embed).

## Why
The user explicitly wants the dealer admin area to feel like a distinct system (dealers may log in directly from the app or a bookmark; the site header is irrelevant and confusing there). AccountPage is for individual users and should stay in the main site experience.

## How to apply
`RootRouter` in `App.tsx` checks three conditions in order:
1. `isStorefront` — regex on `/dealers/:id/storefront` or vitrine-tagged listing URLs → `StorefrontShell`
2. `isDealerPortal` — `location.startsWith('/dealer/dashboard') || location.startsWith('/dealer/marketplace')` → `DealerShell`
3. Everything else → `MarketplaceShell`

`DealerShell` contains only `ScrollToTop`, a `Switch` with the two dealer routes (each wrapped in `ProtectedRoute`), and `Toaster`. No Navbar, no Footer.

## Dealer dashboard sections
DealerDashboardPage has these nav sections (all in NAV_ITEMS and STAFF_SECTIONS):
profil, vitrine, logo, pages, content, annonces, rendez-vous (badge), leads (leadsBadge), stats, avis, domaine, seo, admin (adminOnly).

`DealerStatsSection` and `DealerAvisSection` are self-contained components defined just above the main `DealerDashboardPage` function in DealerDashboardPage.tsx — they carry their own state (statsPeriod, statementMonth, replyTexts, etc.) so they don't pollute the main component scope.
