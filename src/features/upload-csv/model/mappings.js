import { countryFromAlpha3, countryFromGoogle } from "./countries.js";

/**
 * Sources shown in the upload screen's source selector (Q3). "Vigla names"
 * reads canonical DailyRow headers as they are; any other source applies its
 * mapping from HEADER_MAPPINGS. A network prefixes bare campaign ids with its
 * name; a tracker (AppsFlyer, Adjust) takes the network from each row.
 */
const SOURCES = [
  { value: "vigla", label: "Vigla names" },
  { value: "appsflyer", label: "AppsFlyer" },
  { value: "adjust", label: "Adjust" },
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

// Value readers. Text they don't recognise comes back unchanged, so parseRow reports it.

/** `"2026-10-21T00:00:00.000Z"` → `"2026-10-21"`; only midnight, because any other hour isn't a whole day */
const datePart = (text) =>
  text
    .trim()
    .replace(/^(\d{4}-\d{2}-\d{2})[T ]00:00[0:.]*(?:Z|\+00:00)?$/, "$1");

/** `"20261021"` → `"2026-10-21"` */
const compactDate = (text) =>
  text.trim().replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");

/** Millionths of a dollar → dollars: `"12500000"` → `"12.500000"` */
const fromMicros = (text) =>
  /^\d+(?:\.\d+)?$/.test(text.trim())
    ? (Number(text) / 1_000_000).toFixed(6)
    : text;

/** Trackers write a word where a row has no campaign, e.g. organic installs. */
const trackerCampaignId = (text) =>
  /^(?:unknown|none)$/i.test(text.trim()) ? "" : text;

/**
 * Column names of each source's reporting API, lowercased. `#` stands for the
 * cohort day in both names. The value is a DailyRow field, `campaignName`,
 * `network` (trackers only), `currency` or `endDate`; `read` changes the cell's
 * text first. When a file has several columns for one field, the one listed first
 * is used. A column with `refuse` makes the file unusable, for that reason.
 *
 * Not checked against real exports yet. Left out on purpose: AppLovin `ret_*`
 * (counts or rates), TikTok `*_day2` and `*_day6` (other windows than D3 and D7),
 * Liftoff `total_customer_revenue` (the file doesn't say which day it covers).
 */
const HEADER_MAPPINGS = {
  // Cohort API with cumulative values; Master API for impressions and clicks
  appsflyer: {
    install_time: { field: "date", read: datePart },
    "install time": { field: "date", read: datePart },
    pid: "network",
    "media source": "network",
    af_c_id: { field: "campaignId", read: trackerCampaignId },
    "campaign id": { field: "campaignId", read: trackerCampaignId },
    c: "campaignName",
    campaign: "campaignName",
    geo: "country",
    cost: "spend",
    users: "installs",
    "retention_day_#": "retainedD#",
    "af_purchase_unique_users_day_#": "payersD#",
    "af_purchase_sum_day_#": "iapRevD#",
    "af_ad_revenue_sum_day_#": "adRevD#",
    "revenue_sum_day_#": "revD#",
  },
  adjust: {
    day: { field: "date", read: datePart },
    partner: "network",
    partner_name: "network",
    // Adjust lists one campaign's spend and installs under different networks
    network: {
      refuse:
        "the network column splits campaigns; export with partner instead",
    },
    campaign_id_network: { field: "campaignId", read: trackerCampaignId },
    campaign_network: "campaignName",
    country_code: "country",
    currency_code: "currency",
    network_cost: "spend",
    cost: "spend",
    network_impressions: "impressions",
    network_clicks: "clicks",
    "retained_users_d#": "retainedD#",
    "revenue_total_d#": "iapRevD#",
    "ad_revenue_total_d#": "adRevD#",
    "all_revenue_total_d#": "revD#",
  },
  applovin: {
    day: "date",
    campaign_id_external: "campaignId",
    campaign: "campaignName",
    cost: "spend",
    conversions: "installs",
    "unique_purchasers_#d": "payersD#",
    "iap_rev_#d": "iapRevD#",
    "ad_rev_#d": "adRevD#",
    "total_rev_#d": "revD#",
  },
  google: {
    "segments.date": "date",
    "campaign.id": "campaignId",
    "campaign.name": "campaignName",
    "segments.geo_target_country": {
      field: "country",
      read: countryFromGoogle,
    },
    "customer.currency_code": "currency",
    "metrics.cost_micros": { field: "spend", read: fromMicros },
    "metrics.biddable_app_install_conversions": "installs",
    "metrics.impressions": "impressions",
    "metrics.clicks": "clicks",
  },
  unity: {
    timestamp: { field: "date", read: datePart },
    "campaign id": "campaignId",
    "campaign name": "campaignName",
    starts: "impressions",
    "d#retained": "retainedD#",
    "d#payer": "payersD#",
    "d#iaprevenue": "iapRevD#",
    "d#adrevenue": "adRevD#",
  },
  // The API nests installs in a list, so the Ads Manager names are here too
  meta: {
    date_start: "date",
    "reporting starts": "date",
    date_stop: "endDate",
    "reporting ends": "endDate",
    campaign_id: "campaignId",
    "campaign id": "campaignId",
    campaign_name: "campaignName",
    "campaign name": "campaignName",
    account_currency: "currency",
    "amount spent (usd)": "spend",
    mobile_app_install: "installs",
    "mobile app installs": "installs",
    "clicks (all)": "clicks",
  },
  mintegral: {
    date: { field: "date", read: compactDate },
    "campaign id": "campaignId",
    location: "country",
    currency: "currency",
    conversion: "installs",
    impression: "impressions",
    click: "clicks",
  },
  ironsource: {
    date: { field: "date", read: datePart },
    campaign_id: "campaignId",
    campaign_name: "campaignName",
  },
  tiktok: {
    stat_time_day: { field: "date", read: datePart },
    campaign_id: "campaignId",
    campaign_name: "campaignName",
    country_code: "country",
    currency: "currency",
    app_install: "installs",
    next_day_open: "retainedD1",
    day7_retention: "retainedD7",
    total_purchase_value_day0: "iapRevD0",
    ad_impression_ad_revenue_day0: "adRevD0",
  },
  moloco: {
    "campaign.id": "campaignId",
    "campaign.title": "campaignName",
    "campaign.country": { field: "country", read: countryFromAlpha3 },
    "metric.spend": "spend",
    "metric.installs": "installs",
    "metric.impressions": "impressions",
    "metric.clicks": "clicks",
    "metric.cohort_purchaser.d#": "payersD#",
    "metric.cohort_revenue.d#": "revD#",
  },
  liftoff: {
    campaign_id: "campaignId",
    country_code: "country",
  },
};

/** Trackers' names for the networks above, without spaces, marks and `_int`. */
const NETWORK_ALIASES = {
  adwords: "google",
  googleads: "google",
  googleadwords: "google",
  facebook: "meta",
  facebookads: "meta",
  unityads: "unity",
  bytedanceglobal: "tiktok",
  tiktokads: "tiktok",
};

/** Network part of a campaign id from a tracker's name for the network.
 *
 * @param {string} text - e.g. `"Facebook Ads"` or `"applovin_int"`
 * @returns {string} e.g. `"meta"` or `"applovin"`; an unlisted network keeps its own name
 */
function networkFromTracker(text) {
  const name = text
    .trim()
    .toLowerCase()
    .replace(/_int$/, "")
    .replace(/[^a-z0-9]/g, "");
  return Object.hasOwn(NETWORK_ALIASES, name) ? NETWORK_ALIASES[name] : name;
}

export { SOURCES, HEADER_MAPPINGS, networkFromTracker };
