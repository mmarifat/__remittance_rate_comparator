import { getText, num, postForm } from "./http";
import type { ProviderDef } from "./types";
import type { DeliveryMethod, Quote } from "../types";
import { routeFor, urlsFrom, type Routes } from "./routes";

interface RateResponse {
  success: boolean;
  data: {
    rate: number;
    fee: number;
    to_currency?: string;
    has_promo?: boolean;
    standard_rate?: number;
    standard_fee?: number;
  };
}

// Destination ids and order types are the calculator's own (its "bsel_rc_get_countries" and
// "bsel_rc_get_delivery_methods" lists). Pakistan has bank transfer and cash pickup, but no wallet.
const ROUTES: Routes<{ toCountryId: string; orderTypes: [string, DeliveryMethod][] }> = {
  "GBP-BDT": {
    url: "https://remitngo.com/",
    toCountryId: "1",
    orderTypes: [
      ["3", "bank"],
      ["1", "wallet"],
      ["2", "cash"],
    ],
  },
  "GBP-PKR": {
    url: "https://remitngo.com/",
    toCountryId: "60",
    orderTypes: [
      ["3", "bank"],
      ["2", "cash"],
    ],
  },
};
const AMOUNT = 1000;

export const remitngo: ProviderDef = {
  id: "remitngo",
  name: "REMITnGO (BRAC Saajan)",
  urlFor: urlsFrom(ROUTES),
  domain: "remitngo.com",
  async fetchQuotes(corridor) {
    const route = routeFor(ROUTES, corridor);
    // The calculator is a WordPress AJAX action guarded by a nonce printed on the home page.
    const home = await getText("https://remitngo.com/");
    const nonce = home.match(/var bselCalc = \{[^;]*"nonce":"([a-f0-9]+)"/)?.[1];
    if (!nonce) throw new Error("No calculator nonce");

    const quotes: Quote[] = [];
    for (const [orderType, method] of route.orderTypes) {
      const res = await postForm<RateResponse>("https://remitngo.com/wp-admin/admin-ajax.php", {
        action: "bsel_rc_get_rate",
        nonce,
        from_country_id: "4",
        to_country_id: route.toCountryId,
        order_type_id: orderType,
        payment_mode_id: "5",
        amount: String(AMOUNT),
        calculation_type: "1",
      });
      if (!res.success) continue;
      const { data } = res;
      if (data.to_currency && data.to_currency !== corridor.to) {
        throw new Error(`Calculator priced ${data.to_currency}, not ${corridor.to}`);
      }
      quotes.push({
        sendAmount: AMOUNT,
        rate: num(data.standard_rate ?? data.rate),
        fee: num(data.standard_fee ?? data.fee),
        method,
      });
    }
    return quotes;
  },
};
