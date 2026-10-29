import { type Mock, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  type CardRequest,
  type CardResponse,
  Client,
  type MobileRequest,
  type MobileResponse,
  NetworkException,
  Status,
  parseCallback,
  productionBaseUrl,
} from "../index";
import seeds from "./fixtures/corporate.json";

const mobile = {
  amount: 10,
  currency: "USD",
  phone: "243810000001",
  reference: "CORPORATE-SEED-001",
  callbackUrl: "http://localhost:9000/callback",
} satisfies MobileRequest;

const card = {
  amount: 10,
  currency: "USD",
  reference: "CORPORATE-SEED-001",
  callbackUrl: "http://localhost:9000/callback",
  approveUrl: "http://localhost:9000/approve",
  cancelUrl: "http://localhost:9000/cancel",
  declineUrl: "http://localhost:9000/decline",
} satisfies CardRequest;

describe("corporate client", () => {
  let client: Client;
  let http: Mock<typeof globalThis.fetch>;

  beforeEach(() => {
    http = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("Unexpected fetch"));
    client = new Client({ merchant: "TESTMERCHANT", token: "test-token" }, productionBaseUrl, http);
  });

  function respond(body: unknown): void {
    http.mockImplementation(async () => Response.json(body));
  }

  it("sends exact mobile wire fields and reports initiation acceptance", async () => {
    respond(seeds.mobileAccepted);
    const response = await client.mobile(mobile);

    expectTypeOf(response).toEqualTypeOf<MobileResponse>();
    expect(response.code).toBeInstanceOf(Status);
    expect(response.accepted).toBe(true);
    expect(response.orderNumber).toBe("corporate-mobile-001");
    expect(response).not.toHaveProperty("successful");
    expect(response).not.toHaveProperty("amountCustomer");
    expect(Object.isFrozen(response)).toBe(true);
    expect(http).toHaveBeenCalledExactlyOnceWith(`${productionBaseUrl.payment}/paymentService`, {
      method: "POST",
      redirect: "manual",
      signal: expect.any(AbortSignal),
      headers: {
        Accept: "application/json",
        Authorization: "Bearer test-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        merchant: "TESTMERCHANT",
        type: "1",
        amount: 10,
        currency: "USD",
        phone: "243810000001",
        reference: "CORPORATE-SEED-001",
        callback_url: "http://localhost:9000/callback",
      }),
    });
  });

  it("sends exact card wire fields without body credentials or legacy fields", async () => {
    respond(seeds.cardAccepted);
    const response = await client.card(card);

    expectTypeOf(response).toEqualTypeOf<CardResponse>();
    expect(response.accepted).toBe(true);
    expect(response.url).toBe(seeds.cardAccepted.url);
    expect(http).toHaveBeenCalledWith(
      `${productionBaseUrl.payment}/paymentService`,
      expect.objectContaining({
        body: JSON.stringify({
          merchant: "TESTMERCHANT",
          type: "2",
          amount: 10,
          currency: "USD",
          reference: "CORPORATE-SEED-001",
          callback_url: "http://localhost:9000/callback",
          approve_url: "http://localhost:9000/approve",
          cancel_url: "http://localhost:9000/cancel",
          decline_url: "http://localhost:9000/decline",
        }),
      }),
    );
  });

  it("uses the independent check prefix and encodes the order number", async () => {
    respond(seeds.checkSucceeded);
    const response = await client.check("order/with spaces?x=#");

    expect(response.successful).toBe(true);
    expect(response.transaction?.status).toBeInstanceOf(Status);
    expect(response.transaction?.amount).toBe(10);
    expect(response.transaction?.amountCustomer).toBe(10.2);
    expect(Object.isFrozen(response.transaction)).toBe(true);
    expect(http).toHaveBeenCalledWith(
      `${productionBaseUrl.check}/check/order%2Fwith%20spaces%3Fx%3D%23`,
      expect.objectContaining({ method: "GET", body: undefined }),
    );
  });

  it.each([
    ["failed", seeds.checkFailed, 1],
    ["simulator pending", seeds.checkPending, 2],
    ["unknown", seeds.checkUnknown, 987],
  ])("does not turn lookup acceptance into a %s payment success", async (_name, seed, value) => {
    respond(seed);
    const response = await client.check("order");

    expect(response.code.isSuccessful()).toBe(true);
    expect(response.transaction?.status.value).toBe(value);
    expect(response.successful).toBe(false);
  });

  it.each([seeds.checkMissing, { code: "0" }, { code: "0", transaction: null }])(
    "requires a transaction for a successful check",
    async (seed) => {
      respond(seed);
      const response = await client.check("missing");

      expect(response.transaction).toBeNull();
      expect(response.successful).toBe(false);
    },
  );

  it("requires lookup success as well as transaction success", async () => {
    respond({ ...seeds.checkSucceeded, code: "1" });
    expect((await client.check("order")).successful).toBe(false);
  });

  it("parses callback reporting without credentials or a client", () => {
    const response = parseCallback(seeds.callbackSucceeded);

    expect(response.code.value).toBe(0);
    expect(response.successful).toBe(true);
    expect(response).toMatchObject({
      message: "",
      reference: "CORPORATE-SEED-001",
      providerReference: "provider-seed-001",
      amount: 10,
      amountCustomer: 10.2,
      phone: "243810000001",
      currency: "USD",
      createdAt: "29-10-2026 10:00:00",
      channel: "mpesa",
    });
    expect(Object.isFrozen(response)).toBe(true);
    expect(Object.isFrozen(response.code)).toBe(true);
  });

  it("preserves nonzero callback codes without inventing a failure meaning", () => {
    const response = parseCallback(seeds.callbackFailed);

    expect(response.code.value).toBe(17);
    expect(response.code.isFailure()).toBe(false);
    expect(response.successful).toBe(false);
  });

  it("reads only the canonical provider_reference callback field", () => {
    expect(
      parseCallback({ code: "0", providerReference: "legacy-normalized" }).providerReference,
    ).toBeNull();
    expect(
      parseCallback({ code: "0", provider_reference: "wire", providerReference: "legacy" })
        .providerReference,
    ).toBe("wire");
  });

  it("does not allow mutation to make derived outcomes stale", () => {
    const response = parseCallback(seeds.callbackSucceeded);

    expect(Reflect.set(response.code, "value", 1)).toBe(false);
    expect(Reflect.set(response, "successful", false)).toBe(false);
    expect(response.code.isSuccessful()).toBe(true);
    expect(response.successful).toBe(true);
  });

  it.each(["", " ", "not-a-number", Number.NaN, Number.POSITIVE_INFINITY])(
    "normalizes invalid response amount %j as an HTTP protocol error",
    async (amount) => {
      respond({
        ...seeds.checkSucceeded,
        transaction: { ...seeds.checkSucceeded.transaction, amount },
      });

      await expect(client.check("order")).rejects.toMatchObject({
        type: "invalid_response",
        status: 200,
      });
      expect(http).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["mobile", "card"] as const)(
    "reports %s rejection with no accepted collection",
    async (method) => {
      respond(seeds.rejected);
      const response = method === "mobile" ? await client.mobile(mobile) : await client.card(card);

      expect(response.accepted).toBe(false);
      expect(response.orderNumber).toBeNull();
    },
  );

  it("preserves the legacy payout protocol at its explicit endpoint", async () => {
    respond(seeds.mobileAccepted);
    const response = await client.payout(mobile);

    expect(response.accepted).toBe(true);
    expect(http).toHaveBeenCalledWith(
      `${productionBaseUrl.payout}/merchantPayOutService`,
      expect.objectContaining({
        body: JSON.stringify({
          merchant: "TESTMERCHANT",
          type: 1,
          amount: 10,
          currency: "USD",
          phone: mobile.phone,
          reference: mobile.reference,
          callbackUrl: mobile.callbackUrl,
        }),
      }),
    );
  });

  it("routes all operations through the supplied BaseUrl", async () => {
    const local = new Client(
      { merchant: "TEST", token: "test-token" },
      {
        payment: "http://localhost:8080/payments/api/rest/v1/",
        check: "http://localhost:8080/checks/api/rest/v1/",
        payout: "http://localhost:8080/payouts/api/rest/v1/",
      },
      http,
    );
    respond({ code: "1" });
    await local.card(card);
    await local.mobile(mobile);
    await local.payout(mobile);
    await local.check("order");

    expect(http.mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:8080/payments/api/rest/v1/paymentService",
      "http://localhost:8080/payments/api/rest/v1/paymentService",
      "http://localhost:8080/payouts/api/rest/v1/merchantPayOutService",
      "http://localhost:8080/checks/api/rest/v1/check/order",
    ]);
  });

  it("rejects invalid and obsolete request inputs before any HTTP call", async () => {
    await expect(client.mobile({ ...mobile, amount: -1 })).rejects.toThrow();
    await expect(client.mobile({ ...mobile, phone: "243" })).rejects.toThrow();
    await expect(client.mobile({ ...mobile, phone: "abcdefghijkl" })).rejects.toThrow();
    await expect(client.card({ ...card, reference: "   " })).rejects.toThrow();
    await expect(client.mobile({ ...mobile, callbackUrl: "   " })).rejects.toThrow();
    await expect(client.card({ ...card, approveUrl: "   " })).rejects.toThrow();
    await expect(client.card({ ...card, reference: "" })).rejects.toThrow();
    await expect(client.payout({ ...mobile, amount: 0 })).rejects.toThrow();
    await expect(
      client.mobile({ ...mobile, description: "removed" } as MobileRequest),
    ).rejects.toThrow();
    await expect(
      client.mobile({ ...mobile, approveUrl: card.approveUrl } as MobileRequest),
    ).rejects.toThrow();
    await expect(
      client.card({ ...card, homeUrl: "http://localhost" } as CardRequest),
    ).rejects.toThrow();
    await expect(client.card({ ...card, description: "removed" } as CardRequest)).rejects.toThrow();
    await expect(client.check("")).rejects.toThrow("order number");
    await expect(client.check("   ")).rejects.toThrow("order number");
    await expect(client.check(".")).rejects.toThrow("order number");
    await expect(client.check("..")).rejects.toThrow("order number");
    expect(http).not.toHaveBeenCalled();
  });

  it("accepts references longer than the legacy card cap", async () => {
    respond(seeds.cardAccepted);
    await expect(
      client.card({ ...card, reference: "corporate-reference-".repeat(3) }),
    ).resolves.toMatchObject({ accepted: true });
  });

  it("keeps callback validation errors distinct from network failures", () => {
    try {
      parseCallback({ code: "bad", amount: "bad" });
      expect.unreachable("Invalid callback must be rejected");
    } catch (error) {
      expect(error).not.toBeInstanceOf(NetworkException);
      expect(error).toHaveProperty("name", "ZodError");
    }
  });
});
