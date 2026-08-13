export const SELLER_TIERS = {
  free: { label: 'Gratuit', maxActiveListings: 3, boostsPerMonth: 0, badgeColor: 'gray' },
  basic: { label: 'Basic', maxActiveListings: 10, boostsPerMonth: 2, badgeColor: 'blue' },
  pro: { label: 'Pro', maxActiveListings: 50, boostsPerMonth: 10, badgeColor: 'gold' },
} as const;

export type SellerTier = keyof typeof SELLER_TIERS;

export function getTierConfig(tier: string) {
  return SELLER_TIERS[tier as SellerTier] ?? SELLER_TIERS.free;
}
