import { destinationOf, type Corridor, type CountryCode } from "../corridors";
import { atTiers, getJson, num } from "./http";
import { routeFor, urlsFrom, type Routes } from "./routes";
import type { ProviderDef } from "./types";

interface Calculator {
  calculator: { transaction: { conversionRate: string; commissionAmount: number } };
}

// Paysend's corridor pages use a country slug; an unknown one silently shows a different corridor.
// Every sending country needs one, so the record is keyed by CountryCode and a missing entry won't compile.
export const SLUGS: Record<CountryCode, string> = {
  GB: "the-united-kingdom",
  IT: "italy",
  ES: "spain",
  FR: "france",
  DE: "germany",
  PT: "portugal",
  IE: "ireland",
  BE: "belgium",
  NL: "netherlands",
  US: "the-united-states-of-america",
  CA: "canada",
};
const url = (country: CountryCode, corridor: Corridor) =>
  `https://paysend.com/${country === "GB" ? "en-gb" : "en-us"}/send-money/from-${SLUGS[country]}-to-${destinationOf(corridor).slug}`;
const ROUTES: Routes = {
  "GBP-BDT": { url }, "EUR-BDT": { url }, "USD-BDT": { url }, "CAD-BDT": { url },
  "GBP-PKR": { url }, "EUR-PKR": { url }, "USD-PKR": { url }, "CAD-PKR": { url },
};

export const paysend: ProviderDef = {
  id: "paysend",
  name: "Paysend",
  urlFor: urlsFrom(ROUTES),
  domain: "paysend.com",
  fetchQuotes: (corridor) => {
    routeFor(ROUTES, corridor);
    const country = corridor.sendCountry.toLowerCase();
    const currency = corridor.from.toLowerCase();
    const target = destinationOf(corridor).country.toLowerCase();
    return atTiers(async (amount) => {
      const res = await getJson<Calculator>(
        `https://paysend.com/api/calculator?lang=en&country=${country}&operation=send&amount=${amount}&sourceCountry=${country}&targetCountry=${target}&sourceCurrency=${currency}&targetCurrency=${corridor.to.toLowerCase()}`,
      );
      const t = res.calculator.transaction;
      return { sendAmount: amount, rate: num(t.conversionRate), fee: num(t.commissionAmount), method: "bank" };
    }, [100, 1000]);
  },
};
