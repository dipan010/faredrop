// Bindings and settings (docs/lld.md 10). Secrets are optional in the type so
// a missing one fails closed at the point of use, never with a default.
export interface Env {
  DB: D1Database;
  FAREDROP_INGEST_KEY?: string;
  FAREDROP_LINK_KEY?: string;
  FAREDROP_CODE_PEPPER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_DAILY_CAP?: string;
  SITE_ORIGIN?: string;
}
