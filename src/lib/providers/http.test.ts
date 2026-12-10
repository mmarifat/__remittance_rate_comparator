import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Each test gets a fresh http module, so rests from one test don't leak into the next.
async function freshRequest() {
  vi.resetModules();
  return (await import("./http")).request;
}

const answer = (status: number, headers: Record<string, string> = {}) => new Response("{}", { status, headers });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z") });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("request", () => {
  it("leaves a host alone for 30 minutes after a 403, without touching other hosts", async () => {
    const request = await freshRequest();
    fetchMock.mockResolvedValueOnce(answer(403));
    await expect(request("https://blocked.example/a")).rejects.toThrow("HTTP 403 from blocked.example");

    await expect(request("https://blocked.example/b")).rejects.toThrow("left alone until 12:30 UTC");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(answer(200));
    await expect(request("https://other.example/")).resolves.toBeInstanceOf(Response);

    vi.setSystemTime(new Date("2026-12-10T12:30:01Z"));
    fetchMock.mockResolvedValueOnce(answer(200));
    await expect(request("https://blocked.example/c")).resolves.toBeInstanceOf(Response);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rests for as long as a 429's Retry-After asks, without retrying", async () => {
    const request = await freshRequest();
    fetchMock.mockResolvedValueOnce(answer(429, { "Retry-After": "120" }));
    await expect(request("https://busy.example/")).rejects.toThrow("HTTP 429");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-10T12:01:59Z"));
    await expect(request("https://busy.example/")).rejects.toThrow("Not checked");
    vi.setSystemTime(new Date("2026-12-10T12:02:01Z"));
    fetchMock.mockResolvedValueOnce(answer(200));
    await expect(request("https://busy.example/")).resolves.toBeInstanceOf(Response);
  });

  it("rests 5 minutes after a 429 without Retry-After, and never more than an hour", async () => {
    const request = await freshRequest();
    fetchMock.mockResolvedValueOnce(answer(429));
    await expect(request("https://a.example/")).rejects.toThrow("HTTP 429");
    await expect(request("https://a.example/")).rejects.toThrow("until 12:05 UTC");

    fetchMock.mockResolvedValueOnce(answer(429, { "Retry-After": "86400" }));
    await expect(request("https://b.example/")).rejects.toThrow("HTTP 429");
    await expect(request("https://b.example/")).rejects.toThrow("until 13:00 UTC");
  });

  it("doesn't rest a host after other errors", async () => {
    const request = await freshRequest();
    fetchMock.mockResolvedValueOnce(answer(500));
    await expect(request("https://flaky.example/")).rejects.toThrow("HTTP 500");
    fetchMock.mockResolvedValueOnce(answer(200));
    await expect(request("https://flaky.example/")).resolves.toBeInstanceOf(Response);
  });
});
