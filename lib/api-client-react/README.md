# API Client — React (lib/api-client-react)

Auto-generated **React Query hooks** for all AutoMoto API endpoints.

> ⚠️ **Do not edit `src/generated/` by hand.** All changes will be overwritten by codegen.
> To add or change hooks, edit `lib/api-spec/openapi.yaml` and run codegen.

## Setup (in your React app's main.tsx)

```typescript
import { setBaseUrl, setAuthTokenGetter } from '@workspace/api-client-react';

// For web apps (Replit proxy handles routing)
setBaseUrl('');

// For mobile apps (Expo), point to the full API server URL
setBaseUrl('https://your-replit-domain.replit.dev');

// Attach auth token to every request
setAuthTokenGetter(() => localStorage.getItem('automoto_token'));
// Or for Expo:
setAuthTokenGetter(() => SecureStore.getItemAsync('automoto_token'));
```

## Using hooks

```typescript
import {
  useGetListings,
  useGetListing,
  useCreateListing,
  useGetFeaturedListings,
  useGetMe,
  useRequestOtp,
  useVerifyOtp,
} from '@workspace/api-client-react';

// Queries (GET)
const { data, isLoading, error } = useGetListings({
  params: { vehicleType: 'car', minPrice: 1000000, page: 1, limit: 20 }
});

// Mutations (POST/PATCH/DELETE)
const { mutate, isPending } = useCreateListing({
  mutation: {
    onSuccess: (data) => console.log('Created!', data),
    onError: (err) => console.error(err.message),
  }
});
mutate({ title: 'Toyota Corolla 2019', make: 'Toyota', ... });
```

## Available hooks

### Auth
`useRequestOtp` · `useVerifyOtp` · `useGetMe` · `useLogout` · `useUpdateMe`

### Listings
`useGetListings` · `useCreateListing` · `useGetFeaturedListings` · `useGetRecentListings` · `useGetListingsSummary` · `useGetListingMakes` · `useGetMyListings` · `useGetListing` · `useUpdateListing` · `useDeleteListing` · `useAddListingImage` · `useIncrementListingView`

### Dealers
`useGetDealers` · `useCreateDealer` · `useGetFeaturedDealers` · `useGetMyDealer` · `useGetDealer` · `useUpdateDealer` · `useGetDealerListings` · `useGetDealerStats` · `useAddDealerStaff` · `useRemoveDealerStaff`

### Payments
`usePayListingFee` · `usePayPremiumFeature` · `useGetMyPayments`

### Admin
`useAdminGetListings` · `useAdminUpdateListingStatus` · `useAdminGetUsers` · `useAdminUpdateUser` · `useAdminGetDealers` · `useAdminUpdateDealerStatus` · `useAdminGetStats`

### Users
`useGetUserListings`

## custom-fetch.ts

The custom fetch function handles:
- Base URL prepending (`setBaseUrl`)
- Auth token injection (`setAuthTokenGetter`)
- JSON content-type detection
- Typed `ApiError` on non-2xx responses
- No-body response handling (204, etc.)
