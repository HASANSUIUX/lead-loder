// Lead Loder — deploy-time config.
// Option A (recommended for a fixed deployment): fill in your Supabase
// project URL + anon key here before deploying, and the app will use
// Supabase (synced data) for everyone who opens it.
// Option B: leave blank and fill them in the app's Settings screen instead
// (stored in that browser only; repeat once per device).
// The anon key is safe to ship in a client app: row-level security in
// supabase/schema.sql restricts every row to its owner.
window.LL_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: "",
};
