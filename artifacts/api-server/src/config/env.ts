/**
 * @module config/env
 *
 * Centralised, typed environment configuration.
 *
 * All environment variables are read here. Import `env` from this module
 * instead of `process.env` in business logic or route handlers — this makes
 * misconfiguration fail fast with a clear message rather than silently at
 * runtime.
 *
 * Required variables throw at module load time; optional ones fall back to
 * empty strings or a safe default.
 */

/** Throws when a required env var is absent. */
function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

/** Returns an optional env var, defaulting to `fallback`. */
function optional(key: string, fallback = ""): string {
  return process.env[key] ?? fallback;
}

export const env = {
  /** Node runtime environment. */
  NODE_ENV: optional("NODE_ENV", "development"),

  /** TCP port the HTTP server binds to. Validated as a positive integer in index.ts. */
  PORT: optional("PORT", "3000"),

  /** PostgreSQL connection string used by Drizzle ORM. */
  DATABASE_URL: required("DATABASE_URL"),

  /** Twilio credentials for WhatsApp OTP delivery. */
  twilio: {
    accountSid: optional("TWILIO_ACCOUNT_SID"),
    authToken:  optional("TWILIO_AUTH_TOKEN"),
    from:       optional("TWILIO_FROM_NUMBER"),
  },

  /** CinetPay mobile-money payment gateway. */
  cinetPay: {
    apiKey:    optional("CINETPAY_API_KEY"),
    siteId:    optional("CINETPAY_SITE_ID"),
    notifyUrl: optional("CINETPAY_NOTIFY_URL"),
  },

  /** GlobalVIN vehicle-data API (primary VIN decoder). */
  globalVin: {
    apiKey: optional("GLOBALVIN_API_KEY"),
  },

  /** IDAnalyzer identity-verification service. */
  idAnalyzer: {
    apiKey:        optional("IDANALYZER_API_KEY"),
    webhookSecret: optional("IDANALYZER_WEBHOOK_SECRET"),
  },

  /** AWS SDK — Rekognition / Textract / S3. */
  aws: {
    region:          optional("AWS_REGION", "us-east-1"),
    accessKeyId:     optional("AWS_ACCESS_KEY_ID"),
    secretAccessKey: optional("AWS_SECRET_ACCESS_KEY"),
  },

  /** Web Push VAPID credentials. */
  vapid: {
    publicKey:  optional("VAPID_PUBLIC_KEY"),
    privateKey: optional("VAPID_PRIVATE_KEY"),
    subject:    optional("VAPID_SUBJECT", "mailto:admin@automoto.ci"),
  },

  /** Object storage (S3-compatible) configuration. */
  objectStorage: {
    bucketId:          optional("DEFAULT_OBJECT_STORAGE_BUCKET_ID"),
    privateDir:        optional("PRIVATE_OBJECT_DIR"),
    publicSearchPaths: optional("PUBLIC_OBJECT_SEARCH_PATHS"),
  },

  /** Convenience flags derived from NODE_ENV. */
  get isProduction() { return this.NODE_ENV === "production"; },
  get isTest()       { return this.NODE_ENV === "test"; },
  get isDevelopment(){ return this.NODE_ENV === "development"; },
} as const;
