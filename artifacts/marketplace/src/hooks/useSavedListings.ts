import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';

export type SavedListingItem = {
  id: number;
  listingId: number;
  createdAt: string;
  listing: {
    id: number;
    title: string;
    make: string;
    model: string;
    year: number;
    price: number;
    mileage: number | null;
    location: string;
    vehicleType: string;
    condition: string;
    images: string[];
    status: string;
    isFeatured: boolean;
    createdAt: string;
  };
};

export const savedListingsQueryKey = ['listings', 'saved'] as const;

export function useGetSavedListings() {
  return useQuery({
    queryKey: savedListingsQueryKey,
    queryFn: () => customFetch<SavedListingItem[]>('/api/listings/saved'),
    retry: false,
  });
}

export function useSaveListing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listingId: number) =>
      customFetch<{ saved: boolean }>(`/api/listings/${listingId}/save`, { method: 'PUT' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: savedListingsQueryKey });
    },
  });
}

export function useUnsaveListing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listingId: number) =>
      customFetch<{ saved: boolean }>(`/api/listings/${listingId}/save`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: savedListingsQueryKey });
    },
  });
}

export function useIsSaved(listingId: number) {
  const { data: saved } = useGetSavedListings();
  return saved?.some((s) => s.listingId === listingId) ?? false;
}
