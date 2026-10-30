import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AccountException,
  BaseUrl,
  CardRequest,
  type CardRequestInput,
  Client,
  ClientException,
  Credential,
  MobileRequest,
  type MobileRequestInput,
  NetworkException,
  PayoutRequest,
  ServerException,
} from "../index";
import seeds from "./fixtures/corporate.json";

const mobile = {
  amount: 10,
  currency: "USD",
  phone: "243810000001",
  reference: "transport-seed",
  callbackUrl: "http://localhost:9000/callback",
} satisfies MobileRequestInput;
const card = {
  amount: 10,
  currency: "USD",
  reference: "transport-seed",
  callbackUrl: "http://localhost:9000/callback",
  approveUrl: "http://localhost:9000/approve",
  cancelUrl: "http://localhost:9000/cancel",
  declineUrl: "http://localhost:9000/decline",
} satisfies CardRequestInput;
describe("HTTP transport boundary", () => {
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
    vi.unstubAllGlobals();
  });

  it.each(["mobile", "card", "payout"] as const)(
    "never repeats %s after ambiguous network failure",
    async (method) => {
      http.mockRejectedValue(new Error("Connection lost"));
      const request =
        method === "card"
          ? client.card(new CardRequest(card))
          : method === "mobile"
            ? client.mobile(new MobileRequest(mobile))
            : client.payout(new PayoutRequest(mobile));
      await expect(request).rejects.toBeInstanceOf(NetworkException);
      await expect(request).rejects.toHaveProperty("type", "network_error");
      expect(http).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(["mobile", "card", "payout"] as const)(
    "never repeats %s after a server rejection",
    async (method) => {
      http.mockImplementation(async () =>
        Response.json({ message: "Unavailable" }, { status: 500 }),
      );
      const request =
        method === "card"
          ? client.card(new CardRequest(card))
          : method === "mobile"
            ? client.mobile(new MobileRequest(mobile))
            : client.payout(new PayoutRequest(mobile));
      await expect(request).rejects.toBeInstanceOf(ServerException);
      expect(http).toHaveBeenCalledTimes(1);
    },
  );

  it("omits credential-bearing fetch errors from the public failure", async () => {
    http.mockRejectedValue(new Error("Authorization: Bearer private-token; private response body"));
    const result = client.mobile(new MobileRequest(mobile));
    await expect(result).rejects.toMatchObject({ type: "network_error" });
    await expect(result).rejects.not.toHaveProperty("cause");
    await expect(result).rejects.not.toThrow("private-token");
    await expect(result).rejects.not.toThrow("private response body");
  });

  it("retries transient GET failures and reads the recovered outcome", async () => {
    http
      .mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValueOnce(Response.json({ message: "Unavailable" }, { status: 503 }))
      .mockResolvedValueOnce(Response.json(seeds.checkSucceeded));
    const assertion = expect(
      client.check("order").then((response) => response.isSuccessful()),
    ).resolves.toBe(true);
    await vi.runAllTimersAsync();
    await assertion;
    expect(http).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops GET retries after three retries following the original call", async () => {
    http.mockRejectedValue(new Error("Connection lost"));
    const assertion = expect(client.check("order")).rejects.toBeInstanceOf(NetworkException);
    await vi.runAllTimersAsync();
    await assertion;
    expect(http).toHaveBeenCalledTimes(4);
  });

  it.each([
    [401, AccountException],
    [429, AccountException],
    [400, ClientException],
    [403, ClientException],
    [404, ClientException],
  ] as const)(
    "maps HTTP %s without retrying or exposing provider response content",
    async (status, exception) => {
      http.mockResolvedValue(
        Response.json(
          { error: "private provider data", message: "private provider message" },
          { status },
        ),
      );
      const result = client.check("order");
      await expect(result).rejects.toBeInstanceOf(exception);
      await expect(result).rejects.toMatchObject({ status, type: "http_error" });
      await expect(result).rejects.not.toThrow("private provider");
      expect(http).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["<html>private upstream response</html>", "text/html"],
    ["invalid json", "application/json"],
    ["", "application/json"],
  ])(
    "reports unreadable responses without copying their bodies or parser snippets into errors",
    async (body, contentType) => {
      http.mockResolvedValue(new Response(body, { headers: { "Content-Type": contentType } }));
      const result = client.mobile(new MobileRequest(mobile));
      await expect(result).rejects.toMatchObject({
        type: "invalid_response",
        status: 200,
        message: expect.stringContaining(contentType),
      });
      await expect(result).rejects.not.toHaveProperty("cause");
      await expect(result).rejects.not.toThrow("private upstream response");
      expect(http).toHaveBeenCalledTimes(1);
    },
  );

  it.each([{}, { code: "invalid-status" }, { code: "0", transaction: { status: "0" } }])(
    "normalizes malformed check structure without retrying",
    async (body) => {
      http.mockResolvedValue(Response.json(body));
      const result = client.check("order");
      await expect(result).rejects.toMatchObject({ type: "invalid_response", status: 200 });
      await expect(result).rejects.not.toHaveProperty("cause");
      expect(http).toHaveBeenCalledTimes(1);
    },
  );

  it("does not retry unreadable successful GET responses", async () => {
    http.mockResolvedValue(new Response("invalid json"));
    await expect(client.check("order")).rejects.toMatchObject({
      type: "invalid_response",
      status: 200,
    });
    expect(http).toHaveBeenCalledTimes(1);
  });

  it("preserves HTTP classification for non-JSON server errors", async () => {
    http.mockResolvedValue(
      new Response("<html>private body</html>", {
        status: 500,
        headers: { "Content-Type": "text/html" },
      }),
    );
    const result = client.mobile(new MobileRequest(mobile));
    await expect(result).rejects.toBeInstanceOf(ServerException);
    await expect(result).rejects.toMatchObject({ type: "invalid_response", status: 500 });
    await expect(result).rejects.not.toThrow("private body");
    expect(http).toHaveBeenCalledTimes(1);
  });

  it("passes manual redirect handling so bearer credentials and POSTs are never forwarded", async () => {
    http.mockResolvedValue(
      new Response(null, { status: 302, headers: { Location: "https://other.invalid/payment" } }),
    );
    await expect(client.card(new CardRequest(card))).rejects.toMatchObject({
      status: 302,
      type: "unexpected_redirect",
    });
    expect(http).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ redirect: "manual" }),
    );
    expect(http.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(http).toHaveBeenCalledTimes(1);
  });

  function stallUntilAbort(): void {
    http.mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );
  }

  it("aborts a stalled payment after 30 seconds without retrying", async () => {
    stallUntilAbort();
    const assertion = expect(client.mobile(new MobileRequest(mobile))).rejects.toMatchObject({
      type: "timeout",
    });
    await vi.advanceTimersByTimeAsync(29999);
    expect(http.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(http.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(http).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds a stalled check to four 30-second attempts plus retry delays", async () => {
    stallUntilAbort();
    const started = Date.now();
    const assertion = expect(client.check("order")).rejects.toMatchObject({ type: "timeout" });
    await vi.runAllTimersAsync();
    await assertion;
    expect(http).toHaveBeenCalledTimes(4);
    expect(Date.now() - started).toBe(123500);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not retry a known HTTP rejection when its response body times out", async () => {
    http.mockImplementation(async (_url, options) => {
      const body = new ReadableStream({
        start(controller) {
          options?.signal?.addEventListener(
            "abort",
            () => controller.error(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        },
      });
      return new Response(body, { status: 429, headers: { "Content-Type": "application/json" } });
    });
    const assertion = expect(client.check("order")).rejects.toMatchObject({ type: "timeout" });
    await vi.runAllTimersAsync();
    await assertion;
    expect(http).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uses the global fetch only when no fetch implementation is supplied", async () => {
    vi.stubGlobal("fetch", http.mockResolvedValue(Response.json({ code: "1" })));
    const defaultFetchClient = new Client(
      new Credential({ merchant: "TEST", token: "test-token" }),
      BaseUrl.production(),
    );
    await defaultFetchClient.check("order");
    expect(http).toHaveBeenCalledTimes(1);
  });
});
