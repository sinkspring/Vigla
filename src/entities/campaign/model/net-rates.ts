/** Standard VAT included in store prices, by country (docs/domain.md, `Country`).
 * EU rates: europa.eu "VAT rules and rates", read on 2026-12-27. A country not listed has 0.
 */
const VAT_BY_COUNTRY: ReadonlyMap<string, number> = new Map([
  ["AT", 0.2],
  ["BE", 0.21],
  ["BG", 0.2],
  ["CY", 0.19],
  ["CZ", 0.21],
  ["DE", 0.19],
  ["DK", 0.25],
  ["EE", 0.24],
  ["ES", 0.21],
  ["FI", 0.255],
  ["FR", 0.2],
  ["GR", 0.24],
  ["HR", 0.25],
  ["HU", 0.27],
  ["IE", 0.23],
  ["IT", 0.22],
  ["LT", 0.21],
  ["LU", 0.17],
  ["LV", 0.21],
  ["MT", 0.18],
  ["NL", 0.21],
  ["PL", 0.23],
  ["PT", 0.23],
  ["RO", 0.21],
  ["SE", 0.25],
  ["SI", 0.22],
  ["SK", 0.23],
  ["GB", 0.2],
  ["NO", 0.25],
]);

/** The EU-27 plus Iceland, Liechtenstein and Norway. */
const EEA = [
  "AT",
  "BE",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GR",
  "HR",
  "HU",
  "IE",
  "IS",
  "IT",
  "LI",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "NO",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
];

/** The store fee wherever no rule below applies. */
const STANDARD_FEE = 0.3;

/** Lower Android fees for users installed from a date on (docs/domain.md,
 * `StoreFee`). A country is in one rule at most.
 */
const FEE_RULES = [
  {
    countries: new Set(["US", "GB", ...EEA]),
    installedFrom: Temporal.PlainDate.from("2026-06-30"),
    fee: 0.25,
  },
  {
    countries: new Set(["AU", "JP"]),
    installedFrom: Temporal.PlainDate.from("2026-09-30"),
    fee: 0.25,
  },
];

/** VAT rate included in a country's store prices.
 *
 * @param country - ISO alpha-2, or null when the source has no country split
 * @returns From 0 to 1; 0 for a missing or unlisted country
 */
function vatOf(country: string | null): number {
  if (country === null) return 0;
  return VAT_BY_COUNTRY.get(country) ?? 0;
}

/** Google Play's fee on in-app purchases of users installed on a day (Android only, ADR-010).
 *
 * @param country - ISO alpha-2, or null when the source has no country split
 * @param date - Install day, `"YYYY-MM-DD"`
 * @returns From 0 to 1; the standard fee for a missing or unlisted country
 */
function storeFee(country: string | null, date: string): number {
  if (country === null) return STANDARD_FEE;
  const rule = FEE_RULES.find(({ countries }) => countries.has(country));
  if (!rule) return STANDARD_FEE;
  return Temporal.PlainDate.compare(date, rule.installedFrom) >= 0
    ? rule.fee
    : STANDARD_FEE;
}

export { vatOf, storeFee };
