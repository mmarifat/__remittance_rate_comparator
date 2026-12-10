import { afterEach, describe, expect, it, vi } from "vitest";
import { CORRIDORS, getCorridor, inCountry, type CountryCode } from "../corridors";
import type { Quote } from "../types";
import { dahabshiil } from "./dahabshiil";
import { providers } from "./index";
import { nala } from "./nala";
import { paysend } from "./paysend";
import { profee } from "./profee";
import { remitngo } from "./remitngo";
import { sendwave } from "./sendwave";
import { sonalipay } from "./sonalipay";
import { transfergo } from "./transfergo";
import type { ProviderDef } from "./types";
import { westernunion } from "./westernunion";
import { wise } from "./wise";
import { xe } from "./xe";

// Each provider's request and parsing, against responses in the provider's own format. The numbers are
// made up: these tests check that we ask for the right route and read the right fields, and a provider
// changing its format shows up here once its real response is compared with these.

interface Call {
  url: URL;
  method: string;
  body: unknown;
}

type Handler = (call: Call) => unknown;

/** Stubs fetch: the first handler whose host and path match answers; anything else is a 404. */
function serve(handlers: Record<string, Handler>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const raw = typeof init?.body === "string" ? init.body : undefined;
      let body: unknown = raw;
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = Object.fromEntries(new URLSearchParams(raw));
        }
      }
      const call = { url, method: init?.method ?? "GET", body };
      calls.push(call);
      const handler = handlers[`${url.host}${url.pathname}`];
      if (!handler) return new Response("not found", { status: 404 });
      const out = handler(call);
      if (out instanceof Response) return out;
      return typeof out === "string" ? new Response(out) : Response.json(out);
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const corridor = (id: string, country: CountryCode | null = null) => inCountry(getCorridor(id)!, country);

async function quotesOf(provider: ProviderDef, id: string, country: CountryCode | null = null) {
  const out = await provider.fetchQuotes(corridor(id, country));
  return Array.isArray(out) ? { quotes: out, note: undefined } : out;
}

const amountOf = (call: Call) => Number(call.url.searchParams.get("amount") ?? call.url.searchParams.get("sourceAmount"));

describe("provider links", () => {
  it("are complete https addresses for every route and sending country a provider serves", () => {
    for (const c of CORRIDORS) {
      for (const country of c.sendCountries) {
        for (const p of providers) {
          const url = p.urlFor(inCountry(c, country));
          if (url === undefined) continue;
          expect(url, `${p.id} ${c.id} ${country}`).toMatch(/^https:\/\/[^\s]+$/);
          expect(url, `${p.id} ${c.id} ${country}`).not.toContain("undefined");
        }
      }
    }
  });
});

describe("Wise", () => {
  it("reads the bank-to-bank price at each amount", async () => {
    const fees: Record<number, number> = { 100: 0.79, 500: 2.4, 1000: 4.4, 2500: 10.4 };
    const calls = serve({
      "wise.com/gateway/v1/price": (call) => [
        { payInMethod: "DEBIT", payOutMethod: "BANK_TRANSFER", midRate: 160, total: 9 },
        { payInMethod: "BANK_TRANSFER", payOutMethod: "BANK_TRANSFER", midRate: 160, total: fees[amountOf(call)] },
      ],
    });
    const { quotes } = await quotesOf(wise, "GBP-BDT");
    expect(quotes).toEqual([100, 500, 1000, 2500].map((a) => ({ sendAmount: a, rate: 160, fee: fees[a], method: "bank" })));
    expect(calls[0].url.searchParams.get("sourceCurrency")).toBe("GBP");
    expect(calls[0].url.searchParams.get("targetCurrency")).toBe("BDT");
  });
});

describe("NALA", () => {
  it("picks its own rate for the route out of its feed", async () => {
    serve({
      "partners-api.prod.nala-api.com/v1/fx/rates": () => ({
        data: [
          { provider_name: "NALA", source_currency: "GBP", destination_currency: "BDT", rate: "160.1" },
          { provider_name: "NALA", source_currency: "GBP", destination_currency: "PKR", rate: "355.5" },
          { provider_name: "Other", source_currency: "GBP", destination_currency: "PKR", rate: "999" },
        ],
      }),
    });
    const { quotes } = await quotesOf(nala, "GBP-PKR");
    expect(quotes).toEqual([
      { sendAmount: 1, rate: 355.5, fee: 0, method: "bank" },
      { sendAmount: 1, rate: 355.5, fee: 0, method: "wallet" },
    ]);
  });
});

describe("Sendwave", () => {
  it("ranks on the base price and keeps a new-customer campaign as a deal", async () => {
    const calls = serve({
      "app.sendwave.com/v2/pricing-public": (call) => ({
        baseExchangeRate: "159.5",
        baseFeeAmount: "0",
        effectiveExchangeRate: amountOf(call) === 100 ? "161" : "159.5",
        effectiveFeeAmount: "0",
        campaignsApplied: [],
      }),
    });
    const { quotes } = await quotesOf(sendwave, "GBP-BDT");
    expect(quotes.slice(0, 2)).toEqual([
      { sendAmount: 100, rate: 159.5, fee: 0, method: "bank", promo: { rate: 161, fee: 0 } },
      { sendAmount: 100, rate: 159.5, fee: 0, method: "wallet", promo: { rate: 161, fee: 0 } },
    ]);
    expect(quotes.find((q) => q.sendAmount === 1000)?.promo).toBeUndefined();
    expect(calls[0].url.searchParams.get("sendCountryIso2")).toBe("gb");
    expect(calls[0].url.searchParams.get("receiveCountryIso2")).toBe("bd");
  });
});

describe("Profee", () => {
  it("prices the available bank payout and notes a promo fee", async () => {
    const calls = serve({
      "www.profee.com/api/corridors/gb-bd/methods": () => ({
        body: [
          { methodId: "m-old", isAvailable: false, sender: { account: "CARD" }, recipient: { account: "WBANK" } },
          { methodId: "m-wallet", isAvailable: true, sender: { account: "CARD" }, recipient: { account: "WALLET" } },
          { methodId: "m-bank", isAvailable: true, sender: { account: "CARD" }, recipient: { account: "WBANK" } },
        ],
      }),
      "terminal.profee.com/api/v2/transfer/terminal/calculation": (call) => {
        const promo = (call.body as { from: { amount: number } }).from.amount === 100;
        return { body: { currencyRate: { rate: 160.2 }, feeSum: { amount: promo ? 0 : 1.5, type: promo ? "PROMO" : "REGULAR" } } };
      },
    });
    const { quotes, note } = await quotesOf(profee, "GBP-BDT");
    expect(quotes).toEqual([
      { sendAmount: 100, rate: 160.2, fee: 0, method: "bank" },
      { sendAmount: 1000, rate: 160.2, fee: 1.5, method: "bank" },
    ]);
    expect(note).toBe("Fee waived as a first-transfer promo");
    expect(calls[1].body).toMatchObject({ methodId: "m-bank", from: { currency: "GBP", country: 826 }, to: { currency: "BDT", country: 50 } });
  });
});

describe("Paysend", () => {
  it("asks for the sending country's own price, including Belgium", async () => {
    const calls = serve({
      "paysend.com/api/calculator": () => ({ calculator: { transaction: { conversionRate: "134.9", commissionAmount: 1.5 } } }),
    });
    const { quotes } = await quotesOf(paysend, "EUR-BDT", "BE");
    expect(quotes).toEqual([
      { sendAmount: 100, rate: 134.9, fee: 1.5, method: "bank" },
      { sendAmount: 1000, rate: 134.9, fee: 1.5, method: "bank" },
    ]);
    expect(calls[0].url.searchParams.get("sourceCountry")).toBe("be");
    expect(calls[0].url.searchParams.get("sourceCurrency")).toBe("eur");
    expect(paysend.urlFor(corridor("EUR-BDT", "BE"))).toBe("https://paysend.com/en-us/send-money/from-belgium-to-bangladesh");
  });
});

describe("SonaliPay", () => {
  const answer = (currency: string) => ({
    success: true,
    data: { receivingCurrency: currency, exchangeRateApplied: 360, cobAcharges: 0, cmWcharges: 1, coCcharges: 2 },
  });

  it("prices Pakistan for bank and cash, with no wallet", async () => {
    const calls = serve({ "www.sonalipay.co.uk/SPLHome/LoadExchangeRateCalculator": () => answer("PKR") });
    const { quotes } = await quotesOf(sonalipay, "GBP-PKR");
    expect(quotes.slice(0, 2)).toEqual([
      { sendAmount: 100, rate: 360, fee: 0, method: "bank" },
      { sendAmount: 100, rate: 360, fee: 2, method: "cash" },
    ]);
    expect(quotes.some((q) => q.method === "wallet")).toBe(false);
    expect(calls[0].url.searchParams.get("ReceivingCurrency")).toBe("PKR");
  });

  it("refuses an answer priced in another currency", async () => {
    serve({ "www.sonalipay.co.uk/SPLHome/LoadExchangeRateCalculator": () => answer("BDT") });
    await expect(quotesOf(sonalipay, "GBP-PKR")).rejects.toThrow("Calculator priced BDT, not PKR");
  });
});

describe("REMITnGO", () => {
  const home = '<script>var bselCalc = {"ajaxUrl":"https://remitngo.com/wp-admin/admin-ajax.php","nonce":"abc123"};</script>';

  it("asks for Pakistan's bank and cash prices only", async () => {
    const calls = serve({
      "remitngo.com/": () => home,
      "remitngo.com/wp-admin/admin-ajax.php": (call) => {
        const form = call.body as Record<string, string>;
        return { success: true, data: { rate: form.order_type_id === "3" ? 369 : 358.5, fee: 0, to_currency: "PKR" } };
      },
    });
    const { quotes } = await quotesOf(remitngo, "GBP-PKR");
    expect(quotes).toEqual([
      { sendAmount: 1000, rate: 369, fee: 0, method: "bank" },
      { sendAmount: 1000, rate: 358.5, fee: 0, method: "cash" },
    ]);
    const forms = calls.filter((c) => c.method === "POST").map((c) => c.body as Record<string, string>);
    expect(forms.map((f) => [f.to_country_id, f.order_type_id, f.nonce])).toEqual([
      ["60", "3", "abc123"],
      ["60", "2", "abc123"],
    ]);
  });

  it("refuses an answer priced in another currency", async () => {
    serve({
      "remitngo.com/": () => home,
      "remitngo.com/wp-admin/admin-ajax.php": () => ({ success: true, data: { rate: 160, fee: 0, to_currency: "BDT" } }),
    });
    await expect(quotesOf(remitngo, "GBP-PKR")).rejects.toThrow("Calculator priced BDT, not PKR");
  });
});

describe("Western Union", () => {
  it("keeps the cheapest way to pay for each payout, and skips payouts it doesn't know", async () => {
    const calls = serve({
      "www.westernunion.com/wuconnect/prices/catalog": () => ({
        response_status: { code: "P0000" },
        services_groups: [
          {
            service: "500",
            pay_groups: [
              { fund_in: "CC", fx_rate: 158, gross_fee: 9.99 },
              { fund_in: "BA", fx_rate: 158, gross_fee: 0.99 },
            ],
          },
          { service: "800", pay_groups: [{ fund_in: "BA", fx_rate: 157.5, gross_fee: 0.99 }] },
          { service: "999", pay_groups: [{ fund_in: "BA", fx_rate: 1, gross_fee: 0 }] },
        ],
      }),
    });
    const { quotes } = await quotesOf(westernunion, "GBP-BDT");
    expect(quotes.slice(0, 2)).toEqual([
      { sendAmount: 100, rate: 158, fee: 0.99, method: "bank" },
      { sendAmount: 100, rate: 157.5, fee: 0.99, method: "wallet" },
    ]);
    expect(quotes).toHaveLength(8);
    expect(calls[0].body).toMatchObject({ sender: { curr_iso3: "GBP", cty_iso2_ext: "GB" }, receiver: { curr_iso3: "BDT", cty_iso2: "BD" } });
  });

  it("fails on a status other than P0000", async () => {
    serve({ "www.westernunion.com/wuconnect/prices/catalog": () => ({ response_status: { code: "P0043" }, services_groups: [] }) });
    await expect(quotesOf(westernunion, "GBP-BDT")).rejects.toThrow("Western Union status P0043");
  });
});

describe("TransferGo", () => {
  it("reads bank and wallet options", async () => {
    const calls = serve({
      "my.transfergo.com/api/booking/quotes": () => ({
        options: [
          { isDefault: true, rate: { value: "365.1" }, fee: { value: "0.99" }, payOut: { code: "bankAccount" } },
          { isDefault: false, rate: { value: "364" }, fee: { value: "0" }, payOut: { code: "mobileWallet" } },
        ],
      }),
    });
    const { quotes } = await quotesOf(transfergo, "GBP-PKR");
    expect(quotes).toEqual<Quote[]>([
      { sendAmount: 100, rate: 365.1, fee: 0.99, method: "bank" },
      { sendAmount: 100, rate: 364, fee: 0, method: "wallet" },
      { sendAmount: 1000, rate: 365.1, fee: 0.99, method: "bank" },
      { sendAmount: 1000, rate: 364, fee: 0, method: "wallet" },
    ]);
    expect(calls[0].url.searchParams.get("toCountryCode")).toBe("PK");
  });
});

describe("Dahabshiil", () => {
  it("ranks on the standard rate, notes a special one, and skips a payout that fails", async () => {
    serve({
      "apigw.dahabshiil.com/remit/transaction/get-charges-anonymous": (call) => {
        const type = call.url.searchParams.get("type");
        if (type === "Mobile Transfer") return new Response("not offered", { status: 500 });
        const special = type === "Account";
        return { data: { charges: { rate: special ? 362 : 360, base_rate: 360, total_charges: amountOf(call) >= 1000 ? 15 : 1.99 } } };
      },
    });
    const { quotes, note } = await quotesOf(dahabshiil, "GBP-PKR");
    expect(quotes.filter((q) => q.method === "bank")).toHaveLength(4);
    expect(quotes[0]).toEqual({ sendAmount: 100, rate: 360, fee: 1.99, method: "bank", promo: { rate: 362 } });
    expect(quotes.filter((q) => q.method === "cash").map((q) => [q.sendAmount, q.fee, q.promo])).toEqual([
      [100, 1.99, undefined],
      [1000, 15, undefined],
    ]);
    expect(quotes.some((q) => q.method === "wallet")).toBe(false);
    expect(note).toMatch(/^Special rate 362\.00 \(standard 360\.00\)/);
  });
});

describe("XE", () => {
  it("keeps the cheapest way to pay for each delivery method", async () => {
    const calls = serve({
      "launchpad-api.xe.com/v2/quotes": () => ({
        quote: {
          individualQuotes: [
            { deliveryMethod: "BankAccount", settlementMethod: "DebitCard", rate: 159, transferFee: "3.5" },
            { deliveryMethod: "BankAccount", settlementMethod: "BankTransfer", rate: 159, transferFee: "0.5" },
            { deliveryMethod: "MobileWallet", settlementMethod: "BankTransfer", rate: 158.5, transferFee: "1" },
            { deliveryMethod: "CashPayout", settlementMethod: "BankTransfer", rate: 158, transferFee: "2" },
            { deliveryMethod: "Unknown", settlementMethod: "BankTransfer", rate: 1, transferFee: "0" },
          ],
        },
      }),
    });
    const { quotes } = await quotesOf(xe, "GBP-BDT");
    expect(quotes.slice(0, 3)).toEqual([
      { sendAmount: 100, rate: 159, fee: 0.5, method: "bank" },
      { sendAmount: 100, rate: 158.5, fee: 1, method: "wallet" },
      { sendAmount: 100, rate: 158, fee: 2, method: "cash" },
    ]);
    expect(quotes).toHaveLength(6);
    expect(calls[0].body).toMatchObject({ sellCcy: "GBP", buyCcy: "BDT", userCountry: "GB", countryTo: "BD" });
  });
});
