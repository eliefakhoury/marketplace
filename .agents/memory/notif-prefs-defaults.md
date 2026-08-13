---
name: Notification prefs defaults
description: Every key in NotificationPrefs must also appear in DEFAULT_NOTIFICATION_PREFS; missing keys default to undefined (falsy), silently skipping that notification type.
---

## Rule
`artifacts/api-server/src/lib/notificationPrefs.ts` exports both `NotificationPrefs` (interface) and `DEFAULT_NOTIFICATION_PREFS` (object). Every key that exists in the interface **must** be explicitly set to `true` or `false` in `DEFAULT_NOTIFICATION_PREFS`.

**Why:** `parseNotifPrefs(null)` spreads `DEFAULT_NOTIFICATION_PREFS`. A key missing from that object evaluates as `undefined` (falsy), so the conditional `sellerPrefs.<key> ? sendPush(...) : Promise.resolve()` silently takes the no-op branch. `listing_approved` was missing and caused push notifications for admin approval/rejection to never fire.

**How to apply:** Whenever you add a new key to `NotificationPrefs`, add it with a sensible boolean default to `DEFAULT_NOTIFICATION_PREFS` in the same commit.
