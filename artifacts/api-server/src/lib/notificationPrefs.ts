/**
 * Shared notification preference types and parser.
 * Imported by route handlers and background jobs — kept in lib/ to avoid
 * circular dependencies between routes and lib files.
 */

export interface NotificationPrefs {
  listing_expiry: boolean;   // Warning when listing is about to expire
  boost_expiry:   boolean;   // Warning when boost expires / expires in ~24 h
  messages:       boolean;   // New conversation messages
  offers:         boolean;   // New dealer offers received
  availability:   boolean;   // Availability alerts on watched listings
  price_drop:       boolean;   // Price drop on a saved listing
  listing_approved: boolean;   // Listing approved or rejected by admin
  search_alerts:  boolean;   // New listing matching a saved search alert
  push_enabled?:  boolean;   // Master switch for web push delivery
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  listing_expiry:   true,
  boost_expiry:     true,
  messages:         true,
  offers:           true,
  availability:     true,
  price_drop:       true,
  listing_approved: true,
  search_alerts:    true,
  push_enabled:     true,
};

/** Parse the raw JSON string stored in users.notification_prefs. */
export function parseNotifPrefs(raw: string | null | undefined): NotificationPrefs {
  if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
  try { return { ...DEFAULT_NOTIFICATION_PREFS, ...JSON.parse(raw) }; }
  catch { return { ...DEFAULT_NOTIFICATION_PREFS }; }
}
