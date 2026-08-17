import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useAuth } from '@/hooks/useAuth';

function getApiBase(): string {
  const domain = process.env.EXPO_PUBLIC_DOMAIN;
  return domain ? `https://${domain}` : 'http://localhost:3000';
}

const AMENITY_LABELS: Record<string, string> = {
  ac: 'Climatisation', gps: 'GPS', driver: 'Avec chauffeur',
  baby_seat: 'Siège bébé', wifi: 'Wi-Fi', insurance: 'Assurance incluse',
  fuel: 'Carburant inclus', unlimited_km: 'Km illimité', bluetooth: 'Bluetooth',
  roadside: 'Assistance routière', dash_cam: 'Dashcam', roof_rack: 'Galerie',
};

function fmtPrice(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
}

interface Listing {
  id: number;
  title?: string;
  make?: string;
  model?: string;
  year?: number;
  price?: number;
  dailyRate?: number;
  listingType?: string;
  withDriver?: string;
  rentalAmenities?: string;
  rentalDeposit?: number;
  rentalMinDays?: number;
  mileage?: number;
  location?: string;
  condition?: string;
  images?: { id: number; imageUrl: string }[];
  seller?: { firstName?: string; lastName?: string };
  dealer?: { name?: string };
}

// ── Rental conditions mini-block ───────────────────────────────────────────────
function RentalConditions({ listing, colors }: { listing: Listing; colors: ReturnType<typeof useColors> }) {
  const amenities: string[] = (() => {
    try { return listing.rentalAmenities ? JSON.parse(listing.rentalAmenities) : []; }
    catch { return []; }
  })();
  const hasConditions =
    listing.withDriver === 'true' || listing.rentalDeposit || listing.rentalMinDays || amenities.length > 0;
  if (!hasConditions) return null;

  return (
    <View style={[styles.conditionsBox, { backgroundColor: colors.muted, borderColor: colors.border }]}>
      <Text style={[styles.conditionsTitle, { color: colors.primary }]}>Conditions de location</Text>
      <View style={styles.conditionsRow}>
        {listing.withDriver === 'true' && (
          <View style={[styles.conditionChip, { backgroundColor: '#ede9fe' }]}>
            <Text style={[styles.conditionChipText, { color: '#6d28d9' }]}>👤 Avec chauffeur</Text>
          </View>
        )}
        {listing.rentalMinDays != null && (
          <View style={[styles.conditionChip, { backgroundColor: colors.muted }]}>
            <Text style={[styles.conditionChipText, { color: colors.mutedForeground }]}>
              {listing.rentalMinDays}j min
            </Text>
          </View>
        )}
        {listing.rentalDeposit != null && (
          <View style={[styles.conditionChip, { backgroundColor: colors.muted }]}>
            <Text style={[styles.conditionChipText, { color: colors.mutedForeground }]}>
              Caution {new Intl.NumberFormat('fr-FR').format(listing.rentalDeposit)} F
            </Text>
          </View>
        )}
      </View>
      {amenities.length > 0 && (
        <View style={styles.conditionsRow}>
          {amenities.slice(0, 5).map(k =>
            AMENITY_LABELS[k] ? (
              <View key={k} style={[styles.amenityChip, { borderColor: colors.border, backgroundColor: colors.background }]}>
                <Text style={[styles.amenityChipText, { color: colors.primary }]}>{AMENITY_LABELS[k]}</Text>
              </View>
            ) : null
          )}
          {amenities.length > 5 && (
            <Text style={{ fontSize: 11, color: colors.mutedForeground, alignSelf: 'center' }}>
              +{amenities.length - 5}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

// ── Listing card ──────────────────────────────────────────────────────────────
function ListingCard({
  item,
  colors,
  onPress,
}: {
  item: Listing;
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
}) {
  const thumb = item.images?.[0]?.imageUrl;
  const isRental = item.listingType === 'rental' || item.listingType === 'both';
  const name = [item.make, item.model, item.year ? `(${item.year})` : ''].filter(Boolean).join(' ') || item.title || 'Véhicule';

  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
      activeOpacity={0.85}
    >
      {thumb ? (
        <Image source={{ uri: thumb }} style={styles.cardImage} resizeMode="cover" />
      ) : (
        <View style={[styles.cardImagePlaceholder, { backgroundColor: colors.muted }]}>
          <Text style={{ fontSize: 32 }}>🚗</Text>
        </View>
      )}
      <View style={styles.cardBody}>
        {isRental && (
          <View style={[styles.rentalBadge, { backgroundColor: '#dbeafe' }]}>
            <Text style={[styles.rentalBadgeText, { color: '#1d4ed8' }]}>🔑 Location</Text>
          </View>
        )}
        <Text style={[styles.cardTitle, { color: colors.foreground }]} numberOfLines={1}>{name}</Text>
        {item.location && (
          <Text style={[styles.cardLocation, { color: colors.mutedForeground }]} numberOfLines={1}>
            📍 {item.location}
          </Text>
        )}
        {item.mileage != null && (
          <Text style={[styles.cardMeta, { color: colors.mutedForeground }]}>
            {new Intl.NumberFormat('fr-FR').format(item.mileage)} km
          </Text>
        )}
        <View style={styles.cardPriceRow}>
          {isRental && item.dailyRate != null ? (
            <View>
              <Text style={[styles.cardPrice, { color: colors.primary }]}>{fmtPrice(item.dailyRate)}</Text>
              <Text style={[styles.cardPriceSub, { color: colors.mutedForeground }]}>par jour</Text>
            </View>
          ) : item.price != null ? (
            <Text style={[styles.cardPrice, { color: colors.foreground }]}>{fmtPrice(item.price)}</Text>
          ) : null}
        </View>
        {/* Rental condition chips on card */}
        {isRental && (() => {
          const ams: string[] = (() => { try { return item.rentalAmenities ? JSON.parse(item.rentalAmenities) : []; } catch { return []; } })();
          if (item.withDriver !== 'true' && !item.rentalMinDays && ams.length === 0) return null;
          return (
            <View style={styles.cardChips}>
              {item.withDriver === 'true' && (
                <View style={[styles.conditionChip, { backgroundColor: '#ede9fe' }]}>
                  <Text style={[styles.conditionChipText, { color: '#6d28d9' }]}>👤 Chauffeur</Text>
                </View>
              )}
              {item.rentalMinDays != null && (
                <View style={[styles.conditionChip, { backgroundColor: '#f1f5f9' }]}>
                  <Text style={[styles.conditionChipText, { color: '#64748b' }]}>{item.rentalMinDays}j min</Text>
                </View>
              )}
              {ams.slice(0, 2).map(k =>
                AMENITY_LABELS[k] ? (
                  <View key={k} style={[styles.conditionChip, { backgroundColor: '#eff6ff' }]}>
                    <Text style={[styles.conditionChipText, { color: '#2563eb' }]}>{AMENITY_LABELS[k]}</Text>
                  </View>
                ) : null
              )}
            </View>
          );
        })()}
      </View>
    </TouchableOpacity>
  );
}

// ── Detail modal ──────────────────────────────────────────────────────────────
function ListingDetailModal({
  listing,
  colors,
  onClose,
}: {
  listing: Listing | null;
  colors: ReturnType<typeof useColors>;
  onClose: () => void;
}) {
  if (!listing) return null;
  const isRental = listing.listingType === 'rental' || listing.listingType === 'both';
  const name = [listing.make, listing.model, listing.year ? `(${listing.year})` : ''].filter(Boolean).join(' ') || listing.title || 'Véhicule';
  const images = listing.images ?? [];

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <SafeAreaView style={[styles.modalSafe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
          <Text style={[styles.modalTitle, { color: colors.foreground }]} numberOfLines={1}>{name}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={{ fontSize: 18, color: colors.mutedForeground }}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          {/* Image */}
          {images[0] ? (
            <Image source={{ uri: images[0].imageUrl }} style={styles.detailImage} resizeMode="cover" />
          ) : (
            <View style={[styles.detailImagePlaceholder, { backgroundColor: colors.muted }]}>
              <Text style={{ fontSize: 48 }}>🚗</Text>
            </View>
          )}

          <View style={styles.detailBody}>
            {/* Price */}
            <View style={styles.priceBlock}>
              {isRental && listing.listingType !== 'sale' && listing.dailyRate != null && (
                <View>
                  <Text style={[styles.detailPrice, { color: colors.primary }]}>{fmtPrice(listing.dailyRate)}</Text>
                  <Text style={[styles.detailPriceSub, { color: colors.mutedForeground }]}>par jour</Text>
                </View>
              )}
              {(listing.listingType === 'sale' || listing.listingType === 'both') && listing.price != null && (
                <Text style={[styles.detailPrice, { color: colors.foreground }]}>{fmtPrice(listing.price)}</Text>
              )}
            </View>

            {/* Rental conditions */}
            {isRental && <RentalConditions listing={listing} colors={colors} />}

            {/* Key specs */}
            <View style={[styles.specsGrid, { borderColor: colors.border }]}>
              {listing.mileage != null && (
                <View style={styles.specItem}>
                  <Text style={[styles.specLabel, { color: colors.mutedForeground }]}>Kilométrage</Text>
                  <Text style={[styles.specValue, { color: colors.foreground }]}>{new Intl.NumberFormat('fr-FR').format(listing.mileage)} km</Text>
                </View>
              )}
              {listing.condition && (
                <View style={styles.specItem}>
                  <Text style={[styles.specLabel, { color: colors.mutedForeground }]}>État</Text>
                  <Text style={[styles.specValue, { color: colors.foreground }]}>{listing.condition === 'new' ? 'Neuf' : 'Occasion'}</Text>
                </View>
              )}
              {listing.location && (
                <View style={styles.specItem}>
                  <Text style={[styles.specLabel, { color: colors.mutedForeground }]}>Localisation</Text>
                  <Text style={[styles.specValue, { color: colors.foreground }]}>{listing.location}</Text>
                </View>
              )}
              {(listing.dealer?.name || (listing.seller?.firstName)) && (
                <View style={styles.specItem}>
                  <Text style={[styles.specLabel, { color: colors.mutedForeground }]}>Vendeur</Text>
                  <Text style={[styles.specValue, { color: colors.foreground }]}>
                    {listing.dealer?.name ?? [listing.seller?.firstName, listing.seller?.lastName].filter(Boolean).join(' ')}
                  </Text>
                </View>
              )}
            </View>

            {/* Thumbnail strip */}
            {images.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
                {images.slice(1).map(img => (
                  <Image key={img.id} source={{ uri: img.imageUrl }} style={styles.thumbStrip} resizeMode="cover" />
                ))}
              </ScrollView>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// ── Main browse screen ────────────────────────────────────────────────────────
export default function BrowseScreen() {
  const colors = useColors();
  const { token } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [listingType, setListingType] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Listing | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchListings = useCallback(async (opts: { reset?: boolean; q?: string; type?: string; pg?: number } = {}) => {
    const pg = opts.pg ?? page;
    const q = opts.q ?? search;
    const type = opts.type ?? listingType;
    if (opts.reset) setLoading(true);

    try {
      const params = new URLSearchParams({ limit: '20', page: String(pg) });
      if (q) params.set('q', q);
      if (type) params.set('listingType', type);
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${getApiBase()}/api/listings?${params}`, { headers });
      if (!res.ok) return;
      const data = await res.json();
      const items: Listing[] = data.items ?? [];
      if (opts.reset || pg === 1) {
        setListings(items);
      } else {
        setListings(prev => [...prev, ...items]);
      }
      setTotal(data.total ?? 0);
    } catch {
      // network error — keep existing list
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, search, listingType, token]);

  // Initial load
  useEffect(() => { fetchListings({ reset: true, pg: 1 }); }, []);

  const handleSearch = (text: string) => {
    setSearch(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setPage(1);
      fetchListings({ reset: true, q: text, pg: 1 });
    }, 400);
  };

  const handleTypeFilter = (type: string) => {
    setListingType(type);
    setPage(1);
    fetchListings({ reset: true, type, pg: 1 });
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setPage(1);
    fetchListings({ reset: true, pg: 1 });
  };

  const handleLoadMore = () => {
    const loaded = listings.length;
    if (loaded >= total || loading) return;
    const next = page + 1;
    setPage(next);
    fetchListings({ pg: next });
  };

  const TYPE_FILTERS = [
    { value: '',       label: 'Tout' },
    { value: 'sale',   label: '🏷 Vente' },
    { value: 'rental', label: '🔑 Location' },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Search bar */}
      <View style={[styles.searchRow, { borderBottomColor: colors.border }]}>
        <View style={[styles.searchBox, { backgroundColor: colors.muted, borderColor: colors.border }]}>
          <Text style={{ fontSize: 15, color: colors.mutedForeground, marginRight: 6 }}>🔍</Text>
          <TextInput
            value={search}
            onChangeText={handleSearch}
            placeholder="Marque, modèle…"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.searchInput, { color: colors.foreground }]}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
      </View>

      {/* Type filter pills */}
      <View style={[styles.pills, { borderBottomColor: colors.border }]}>
        {TYPE_FILTERS.map(f => {
          const active = listingType === f.value;
          return (
            <Pressable
              key={f.value || 'all'}
              onPress={() => handleTypeFilter(active && f.value !== '' ? '' : f.value)}
              style={[
                styles.pill,
                { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : 'transparent' },
              ]}
            >
              <Text style={[styles.pillText, { color: active ? '#fff' : colors.mutedForeground }]}>{f.label}</Text>
            </Pressable>
          );
        })}
        {total > 0 && (
          <Text style={[styles.totalText, { color: colors.mutedForeground }]}>{total} annonce{total > 1 ? 's' : ''}</Text>
        )}
      </View>

      {/* List */}
      {loading && listings.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : listings.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ fontSize: 40, marginBottom: 12 }}>🔍</Text>
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>Aucune annonce</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Modifiez vos critères de recherche</Text>
        </View>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={it => String(it.id)}
          renderItem={({ item }) => (
            <ListingCard item={item} colors={colors} onPress={() => setSelected(item)} />
          )}
          contentContainerStyle={{ padding: 12, paddingBottom: 100 }}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            loading && listings.length > 0 ? (
              <ActivityIndicator style={{ margin: 16 }} color={colors.primary} />
            ) : null
          }
        />
      )}

      {/* Detail modal */}
      <ListingDetailModal listing={selected} colors={colors} onClose={() => setSelected(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  searchRow: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  searchBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, height: 38 },
  searchInput: { flex: 1, fontSize: 15 },
  pills: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  pill: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 5 },
  pillText: { fontSize: 13, fontWeight: '500' },
  totalText: { fontSize: 12, marginLeft: 'auto' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '600', textAlign: 'center', marginBottom: 4 },
  emptyText: { fontSize: 14, textAlign: 'center' },

  // Card
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardImage: { width: '100%', height: 160 },
  cardImagePlaceholder: { width: '100%', height: 160, alignItems: 'center', justifyContent: 'center' },
  cardBody: { padding: 12, gap: 4 },
  rentalBadge: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 2 },
  rentalBadgeText: { fontSize: 11, fontWeight: '600' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  cardLocation: { fontSize: 12 },
  cardMeta: { fontSize: 12 },
  cardPriceRow: { marginTop: 4 },
  cardPrice: { fontSize: 18, fontWeight: '700' },
  cardPriceSub: { fontSize: 11 },
  cardChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },

  // Condition chips
  conditionChip: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  conditionChipText: { fontSize: 11, fontWeight: '500' },
  amenityChip: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2 },
  amenityChipText: { fontSize: 11, fontWeight: '500' },

  // Conditions box
  conditionsBox: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 6, marginTop: 8 },
  conditionsTitle: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  conditionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  // Modal
  modalSafe: { flex: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  modalTitle: { flex: 1, fontSize: 17, fontWeight: '600' },
  closeBtn: { padding: 4 },
  detailImage: { width: '100%', height: 240 },
  detailImagePlaceholder: { width: '100%', height: 240, alignItems: 'center', justifyContent: 'center' },
  detailBody: { padding: 16, gap: 8 },
  priceBlock: { gap: 2 },
  detailPrice: { fontSize: 28, fontWeight: '700' },
  detailPriceSub: { fontSize: 13 },
  specsGrid: { borderWidth: 1, borderRadius: 10, overflow: 'hidden', marginTop: 8 },
  specItem: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  specLabel: { fontSize: 13 },
  specValue: { fontSize: 13, fontWeight: '600' },
  thumbStrip: { width: 100, height: 70, borderRadius: 8, marginRight: 8 },
});
