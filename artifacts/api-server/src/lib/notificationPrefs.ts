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
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  listing_expiry: true,
  boost_expiry:   true,
  messages:       true,
  offers:         true,
  availability:   true,
};

/** Parse the raw JSON string stored in users.notification_prefs. */
export function parseNotifPrefs(raw: string | null | undefined): NotificationPrefs {
  if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
  try { return { ...DEFAULT_NOTIFICATION_PREFS, ...JSON.parse(raw) }; }
  catch { return { ...DEFAULT_NOTIFICATION_PREFS }; }
}
