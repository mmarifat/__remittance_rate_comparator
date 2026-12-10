import { COUNTRIES, DESTINATIONS, type Corridor, type CountryCode } from "./corridors";

// Wording shared by the server's metadata (src/lib/seo.ts) and the page's tab title, kept apart from
// seo.ts so the browser bundle doesn't pull in the provider registry.

const SHORT_NAMES: Partial<Record<CountryCode, string>> = { GB: "UK", US: "US" };

/** "UK", "Spain": a sending country on its own. */
export const shortName = (country: CountryCode): string => SHORT_NAMES[country] ?? COUNTRIES[country].name;

/** Countries whose name takes "the" in a sentence. */
const WITH_THE: ReadonlySet<CountryCode> = new Set(["NL"]);

/** "the UK", "the Netherlands", "Spain": a sending country as it reads after "from". */
export function place(country: CountryCode): string {
  const short = SHORT_NAMES[country];
  if (short) return `the ${short}`;
  return WITH_THE.has(country) ? `the ${COUNTRIES[country].name}` : COUNTRIES[country].name;
}

/** Longest headline that still shows in full in search results. */
const MAX_HEADLINE = 65;

/**
 * "Send money from the UK to Pakistan: live GBP to PKR rates", what a corridor's page is called. A long
 * country name drops "live" so the headline still fits in search results.
 */
export function corridorHeadline(corridor: Pick<Corridor, "from" | "to">, country: CountryCode): string {
  const start = `Send money from ${place(country)} to ${DESTINATIONS[corridor.to].countryName}:`;
  const full = `${start} live ${corridor.from} to ${corridor.to} rates`;
  return full.length <= MAX_HEADLINE ? full : `${start} ${corridor.from} to ${corridor.to} rates`;
}
