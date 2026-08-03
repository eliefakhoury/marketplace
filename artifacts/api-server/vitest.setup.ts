/**
 * Vitest global setup — runs before any test module is imported.
 *
 * Setting fake VAPID env vars here ensures that when webPush.ts is imported
 * during the test run, `vapidConfigured` is set to `true`.  The actual
 * web-push npm module is mocked in the test file, so no real network calls
 * are made and key validation never occurs.
 */
process.env.VAPID_PUBLIC_KEY = "BFakeVapidPublicKeyForTestingOnlyXXXXXXXXXXXXXXXXXXX";
process.env.VAPID_PRIVATE_KEY = "FakeVapidPrivateKeyForTestingOnlyXXXXXXX";
