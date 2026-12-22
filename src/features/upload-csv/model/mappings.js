/**
 * Sources shown in the upload screen's source selector (Q3). "Vigla names"
 * reads canonical DailyRow headers as they are; a network source applies that
 * network's mapping from HEADER_MAPPINGS and prefixes bare campaign ids with
 * its name.
 */
const SOURCES = [
  { value: "vigla", label: "Vigla names" },
  { value: "applovin", label: "AppLovin" },
  { value: "google", label: "Google" },
  { value: "unity", label: "Unity" },
  { value: "meta", label: "Meta" },
  { value: "mintegral", label: "Mintegral" },
  { value: "ironsource", label: "ironSource" },
  { value: "tiktok", label: "TikTok" },
  { value: "moloco", label: "Moloco" },
  { value: "liftoff", label: "Liftoff" },
];

/**
 * Per-network source-header aliases, keyed by the header lowercased and
 * trimmed: source header -> canonical DailyRow field.
 *
 * TODO before the TypeScript migration: fill in the real export headers for
 * every network. For now every network uses the canonical Vigla headers
 * through the shared fallback in import.js; no network has aliases yet.
 */
const HEADER_MAPPINGS = {
  applovin: {},
  google: {},
  unity: {},
  meta: {},
  mintegral: {},
  ironsource: {},
  tiktok: {},
  moloco: {},
  liftoff: {},
};

export { SOURCES, HEADER_MAPPINGS };
