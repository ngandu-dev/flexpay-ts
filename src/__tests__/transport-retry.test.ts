import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BaseUrl,
  CardRequest,
  Client,
  Credential,
  MobileRequest,
  PayoutRequest,
  ServerException,
} from "../index";
import seeds from "./fixtures/corporate.json";

describe("provider retry instructions", () => {
  let client: Client;
  let http: Mock<typeof globalThis.fetch>;

  beforeEach(() => {
    http = vi.fn<typeof globalThis.fetch>();
    client = new Client(
      new Credential({ merchant: "TESTMERCHANT", token: "test-token" }),
      BaseUrl.production(),
      http,
    );
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([1, 2])("waits %s seconds when a server requests a bounded delay", async (seconds) => {
    http
      .mockResolvedValueOnce(
        Response.json(null, { status: 503, headers: { "Retry-After": String(seconds) } }),
      )
      .mockResolvedValueOnce(Response.json(seeds.checkSucceeded));
    const assertion = expect(
      client.check("order").then((response) => response.isSuccessful()),
    ).resolves.toBe(true);
    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
    expect(http).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(http).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retains the default backoff when the provider requests a shorter wait", async () => {
    http
      .mockResolvedValueOnce(Response.json(null, { status: 503, headers: { "Retry-After": "0" } }))
      .mockResolvedValueOnce(Response.json(null, { status: 503, headers: { "Retry-After": "0" } }))
      .mockResolvedValueOnce(Response.json(null, { status: 503, headers: { "Retry-After": "1" } }))
      .mockResolvedValueOnce(Response.json(seeds.checkSucceeded));
    const started = Date.now();
    const assertion = expect(
      client.check("order").then((response) => response.isSuccessful()),
    ).resolves.toBe(true);
    await vi.advanceTimersByTimeAsync(499);
    expect(http).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(http).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(http).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(http).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1999);
    expect(http).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(http).toHaveBeenCalledTimes(4);
    expect(Date.now() - started).toBe(3500);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["120", "Thu, 31 Dec 2099 23:59:59 GMT", "tomorrow", "", "0.5", "-1"])(
    "does not retry when Retry-After is outside the bounded integer policy: %s",
    async (retryAfter) => {
      http.mockResolvedValue(
        Response.json(null, { status: 503, headers: { "Retry-After": retryAfter } }),
      );
      const result = client.check("order");
      await expect(result).rejects.toBeInstanceOf(ServerException);
      await expect(result).rejects.toMatchObject({
        type: "http_error",
        status: 503,
        message: "FlexPay rejected the HTTP request (HTTP 503/http_error)",
      });
      await expect(result).rejects.not.toHaveProperty("headers");
      await expect(result).rejects.not.toHaveProperty("cause");
      expect(http).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("honors a long server wait even when the error body is not JSON", async () => {
    http.mockResolvedValue(
      new Response("<html>private upstream response</html>", {
        status: 503,
        headers: { "Retry-After": "120", "Content-Type": "text/html" },
      }),
    );
    const result = client.check("order");
    await expect(result).rejects.toBeInstanceOf(ServerException);
    await expect(result).rejects.toMatchObject({ type: "invalid_response", status: 503 });
    await expect(result).rejects.not.toThrow("private upstream response");
    expect(http).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("limits repeated short server waits to three retries", async () => {
    http.mockImplementation(async () =>
      Response.json(null, { status: 503, headers: { "Retry-After": "2" } }),
    );
    const started = Date.now();
    const assertion = expect(client.check("order")).rejects.toBeInstanceOf(ServerException);
    await vi.runAllTimersAsync();
    await assertion;
    expect(http).toHaveBeenCalledTimes(4);
    expect(Date.now() - started).toBe(6000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["mobile", "card", "payout"] as const)(
    "does not repeat %s even when the server requests a short retry delay",
    async (method) => {
      http.mockResolvedValue(Response.json(null, { status: 503, headers: { "Retry-After": "1" } }));
      const common = {
        amount: 10,
        currency: "USD" as const,
        reference: "transport-seed",
        callbackUrl: "https://merchant.invalid/callback",
      };
      const result =
        method === "card"
          ? client.card(
              new CardRequest({
                ...common,
                approveUrl: "https://merchant.invalid/approve",
                cancelUrl: "https://merchant.invalid/cancel",
                declineUrl: "https://merchant.invalid/decline",
              }),
            )
          : method === "mobile"
            ? client.mobile(new MobileRequest({ ...common, phone: "243810000001" }))
            : client.payout(new PayoutRequest({ ...common, phone: "243810000001" }));
      await expect(result).rejects.toBeInstanceOf(ServerException);
      expect(http).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
