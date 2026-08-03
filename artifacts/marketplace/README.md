# Marketplace Web App

User-facing React/Vite web application. Served at the root path `/`.

## Stack
- **Framework:** React 18 + Vite + TypeScript
- **Styling:** Tailwind CSS v4 + shadcn/ui
- **Routing:** Wouter
- **Data fetching:** TanStack Query v5 + auto-generated hooks from `@workspace/api-client-react`
- **Auth:** Custom `useAuth` hook + localStorage token + `setAuthTokenGetter`

## Pages

| Route | File | Auth required |
|---|---|---|
| `/` | `HomePage.tsx` | No |
| `/listings` | `ListingsPage.tsx` | No |
| `/listings/:id` | `ListingDetailPage.tsx` | No |
| `/sell` | `SellPage.tsx` | ✅ |
| `/my-listings` | `MyListingsPage.tsx` | ✅ |
| `/dealers` | `DealersPage.tsx` | No |
| `/dealers/:id` | `DealerPage.tsx` | No |
| `/dealer/register` | `DealerRegisterPage.tsx` | ✅ |
| `/dealer/dashboard` | `DealerDashboardPage.tsx` | ✅ |
| `/profile` | `ProfilePage.tsx` | ✅ |
| `/login` | `LoginPage.tsx` | No |

## Shared components

```
src/components/
├── Navbar.tsx           # Top navigation bar (logo, search, login/avatar)
├── Footer.tsx           # Site footer
├── ListingCard.tsx      # Vehicle card (image, title, price, location)
├── DealerCard.tsx       # Dealer card (logo, name, city, listing count)
├── PriceDisplay.tsx     # Formats XOF: "1 500 000 FCFA"
├── ProtectedRoute.tsx   # Redirects to /login if not authenticated
└── ui/                  # shadcn/ui primitives (do not edit)
```

## Auth setup (src/main.tsx)

```typescript
import { setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';

setBaseUrl('');  // relative URLs, proxied by Replit
setAuthTokenGetter(() => localStorage.getItem('automoto_token'));
```

## Using the auth hook

```typescript
import { useAuth } from '@/hooks/useAuth';

function MyComponent() {
  const { user, isAuthenticated, login, logout } = useAuth();
}
```

## Using API hooks

All hooks come from `@workspace/api-client-react` (auto-generated — do not edit):

```typescript
import { useGetListings, useCreateListing } from '@workspace/api-client-react';

// Query
const { data, isLoading } = useGetListings({ params: { vehicleType: 'car', page: 1 } });

// Mutation
const { mutate } = useCreateListing();
mutate({ title: '...', make: 'Toyota', ... });
```

## Price formatting

Always use `<PriceDisplay price={number} />` or the helper directly:

```typescript
new Intl.NumberFormat('fr-FR').format(price) + ' FCFA'
// → "1 500 000 FCFA"
```

## Adding a new page

1. Create `src/pages/MyNewPage.tsx`
2. Add the route to `src/App.tsx`
3. Add a link in `src/components/Navbar.tsx` if it needs navigation

## Commands

```bash
pnpm run dev      # Start dev server
pnpm run build    # Production build → dist/public/
```
