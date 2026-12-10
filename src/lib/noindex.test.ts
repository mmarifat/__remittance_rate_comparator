import { afterEach, describe, expect, it, vi } from "vitest";

// The root layout loads Google Fonts, which only works inside a Next build.
vi.mock("next/font/google", () => ({ Anek_Bangla: () => ({ variable: "" }), Hind_Siliguri: () => ({ variable: "" }) }));

// NOINDEX is read once when site.ts loads, so each case loads the modules afresh with the variable set.
async function load(value: string | undefined) {
  vi.resetModules();
  vi.stubEnv("NOINDEX", value);
  const [{ NOINDEX }, robots, sitemap, layout, config] = await Promise.all([
    import("./site"),
    import("@/app/robots"),
    import("@/app/sitemap"),
    import("@/app/layout"),
    import("../../next.config"),
  ]);
  const headers = await config.default.headers!();
  return {
    NOINDEX,
    robots: robots.default(),
    sitemap: sitemap.default(),
    metaRobots: layout.metadata.robots,
    robotsHeader: headers[0].headers.find((h) => h.key === "X-Robots-Tag")?.value,
  };
}

afterEach(() => vi.unstubAllEnvs());

describe("NOINDEX", () => {
  it("leaves the public site open to search engines when unset", async () => {
    const site = await load(undefined);
    expect(site.NOINDEX).toBe(false);
    expect(site.robots.rules).toEqual({ userAgent: "*", allow: "/", disallow: "/api/" });
    expect(site.robots.sitemap).toMatch(/\/sitemap\.xml$/);
    expect(site.sitemap.length).toBeGreaterThan(10);
    expect(site.metaRobots).toBeUndefined();
    expect(site.robotsHeader).toBeUndefined();
  });

  it.each(["1", "true", "YES", " 1 "])("keeps search engines out when set to %j", async (value) => {
    const site = await load(value);
    expect(site.NOINDEX).toBe(true);
    expect(site.robots).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    expect(site.sitemap).toEqual([]);
    expect(site.metaRobots).toEqual({ index: false, follow: false });
    expect(site.robotsHeader).toBe("noindex, nofollow");
  });

  it.each(["0", "false", "", "no"])("stays off for %j", async (value) => {
    expect((await load(value)).NOINDEX).toBe(false);
  });
});
