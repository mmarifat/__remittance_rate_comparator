import { atTiers, getJson, num } from "./http";
import type { ProviderDef } from "./types";
import type { DeliveryMethod } from "../types";
import { routeFor, urlsFrom, type Routes } from "./routes";

interface SonaliQuote {
  success: boolean;
  data: {
    receivingCurrency?: string;
    exchangeRateApplied: number;
    /** Credit to another bank. */
    cobAcharges: number;
    /** Mobile wallet. */
    cmWcharges: number;
    /** Cash over the counter. */
    coCcharges: number;
  };
}

const FEES: Record<DeliveryMethod, (data: SonaliQuote["data"]) => number> = {
  bank: (d) => d.cobAcharges,
  wallet: (d) => d.cmWcharges,
  cash: (d) => d.coCcharges,
};

// The calculator prices any receiving currency SonaliPay supports. Bangladesh pays out to banks, wallets
// and cash. Pakistan pays out through Faysal Bank, to banks and cash; no Pakistan wallet payout is offered.
const ROUTES: Routes<{ methods: DeliveryMethod[] }> = {
  "GBP-BDT": { url: "https://www.sonalipay.co.uk/", methods: ["bank", "wallet", "cash"] },
  "GBP-PKR": { url: "https://www.sonalipay.co.uk/", methods: ["bank", "cash"] },
};

export const sonalipay: ProviderDef = {
  id: "sonalipay",
  name: "SonaliPay",
  urlFor: urlsFrom(ROUTES),
  domain: "sonalipay.co.uk",
  fetchQuotes: (corridor) => {
    const { methods } = routeFor(ROUTES, corridor);
    return atTiers(async (amount) => {
      const { data } = await getJson<SonaliQuote>(
        `https://www.sonalipay.co.uk/SPLHome/LoadExchangeRateCalculator?SendingCurrency=GBP&ReceivingCurrency=${corridor.to}&amount=${amount}`,
        { headers: { "X-Requested-With": "XMLHttpRequest" } },
      );
      if (data.receivingCurrency && data.receivingCurrency !== corridor.to) {
        throw new Error(`Calculator priced ${data.receivingCurrency}, not ${corridor.to}`);
      }
      const rate = num(data.exchangeRateApplied);
      return methods.map((method) => ({ sendAmount: amount, rate, fee: num(FEES[method](data)), method }));
    });
  },
};
