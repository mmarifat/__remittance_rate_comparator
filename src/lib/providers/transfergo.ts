import { destinationOf, type Corridor } from "../corridors";
import { atTiers, getJson, num } from "./http";
import { routeFor, urlsFrom, type Routes } from "./routes";
import type { ProviderDef } from "./types";

interface TransferGoQuotes {
  options: {
    isDefault: boolean;
    rate: { value: string };
    fee: { value: string };
    payOut: { code: string };
  }[];
}

// TransferGo sends from the UK and Europe; it doesn't offer US or Canadian senders.
const url = (_country: string, corridor: Corridor) =>
  `https://www.transfergo.com/send-money-to-${destinationOf(corridor).slug}`;
// The Netherlands isn't verified yet: TransferGo answered HTTP 429 when it was checked (December 2026).
const EURO = ["IT", "ES", "FR", "DE", "PT", "IE", "BE"] as const;
const ROUTES: Routes = {
  "GBP-BDT": { url }, "EUR-BDT": { url, countries: EURO }, "GBP-PKR": { url }, "EUR-PKR": { url, countries: EURO },
};

export const transfergo: ProviderDef = {
  id: "transfergo",
  name: "TransferGo",
  urlFor: urlsFrom(ROUTES),
  domain: "transfergo.com",
  // TransferGo's Cloudflare rate limit is strict (an hour-long block after a burst), so ask for fewer tiers.
  fetchQuotes: (corridor) => {
    routeFor(ROUTES, corridor);
    return atTiers(async (amount) => {
      const res = await getJson<TransferGoQuotes>(
        `https://my.transfergo.com/api/booking/quotes?fromCurrencyCode=${corridor.from}&toCurrencyCode=${corridor.to}&fromCountryCode=${corridor.sendCountry}&toCountryCode=${destinationOf(corridor).country}&amount=${amount}&calculationBase=sendAmount&business=0`,
      );
      return res.options.map((o) => ({
        sendAmount: amount,
        rate: num(o.rate.value),
        fee: num(o.fee.value),
        method: o.payOut.code === "mobileWallet" ? ("wallet" as const) : ("bank" as const),
      }));
    }, [100, 1000]);
  },
};
