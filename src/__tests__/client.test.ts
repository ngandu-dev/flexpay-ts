import { type Mock, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  BaseUrl,
  CallbackResponse,
  CardRequest,
  type CardRequestInput,
  type CardResponse,
  Client,
  Credential,
  MobileRequest,
  type MobileRequestInput,
  type MobileResponse,
  NetworkException,
  PayoutRequest,
  Status,
} from "../index";
import seeds from "./fixtures/corporate.json";

const mobile = {
  amount: 10,
  currency: "USD",
  phone: "243810000001",
  reference: "CORPORATE-SEED-001",
  callbackUrl: "http://localhost:9000/callback",
} satisfies MobileRequestInput;
const card = {
  amount: 10,
  currency: "USD",
  reference: "CORPORATE-SEED-001",
  callbackUrl: "http://localhost:9000/callback",
  approveUrl: "http://localhost:9000/approve",
  cancelUrl: "http://localhost:9000/cancel",
  declineUrl: "http://localhost:9000/decline",
} satisfies CardRequestInput;
describe("corporate client", () => {
  let client: Client;
  let http: Mock<typeof globalThis.fetch>;

  beforeEach(() => {
    http = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("Unexpected fetch"));
    client = new Client(
      new Credential({ merchant: "TESTMERCHANT", token: "test-token" }),
      BaseUrl.production(),
      http,
    );
  });

  function respond(body: unknown): void {
    http.mockImplementation(async () => Response.json(body));
  }

  it("sends exact mobile wire fields and reports initiation acceptance", async () => {
    respond(seeds.mobileAccepted);
    const response = await client.mobile(new MobileRequest(mobile));
    expectTypeOf(response).toEqualTypeOf<MobileResponse>();
    expect(response.code).toBeInstanceOf(Status);
    expect(response.isAccepted()).toBe(true);
    expect(response.orderNumber).toBe("corporate-mobile-001");
    expect(response).not.toHaveProperty("successful");
    expect(response).not.toHaveProperty("amountCustomer");
    expect(Object.isFrozen(response)).toBe(true);
    expect(http).toHaveBeenCalledExactlyOnceWith(`${BaseUrl.production().payment}/paymentService`, {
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
    const response = await client.card(new CardRequest(card));
    expectTypeOf(response).toEqualTypeOf<CardResponse>();
    expect(response.isAccepted()).toBe(true);
    expect(response.url).toBe(seeds.cardAccepted.url);
    expect(http).toHaveBeenCalledWith(
      `${BaseUrl.production().payment}/paymentService`,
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
    expect(response.isSuccessful()).toBe(true);
    expect(response.transaction?.status).toBeInstanceOf(Status);
    expect(response.transaction?.amount).toBe(10);
    expect(response.transaction?.amountCustomer).toBe(10.2);
    expect(Object.isFrozen(response.transaction)).toBe(true);
    expect(http).toHaveBeenCalledWith(
      `${BaseUrl.production().check}/check/order%2Fwith%20spaces%3Fx%3D%23`,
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
    expect(response.isSuccessful()).toBe(false);
  });

  it.each([seeds.checkMissing, { code: "0" }, { code: "0", transaction: null }])(
    "requires a transaction for a successful check",
    async (seed) => {
      respond(seed);
      const response = await client.check("missing");
      expect(response.transaction).toBeNull();
      expect(response.isSuccessful()).toBe(false);
    },
  );

  it("requires lookup success as well as transaction success", async () => {
    respond({ ...seeds.checkSucceeded, code: "1" });
    expect((await client.check("order")).isSuccessful()).toBe(false);
  });

  it("parses callback reporting without credentials or a client", () => {
    const response = CallbackResponse.fromPayload(seeds.callbackSucceeded);
    expect(response.code.value).toBe(0);
    expect(response.isSuccessful()).toBe(true);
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
    const response = CallbackResponse.fromPayload(seeds.callbackFailed);
    expect(response.code.value).toBe(17);
    expect(response.code.isFailure()).toBe(false);
    expect(response.isSuccessful()).toBe(false);
  });

  it("reads only the canonical provider_reference callback field", () => {
    expect(
      CallbackResponse.fromPayload({ code: "0", providerReference: "legacy-normalized" })
        .providerReference,
    ).toBeNull();
    expect(
      CallbackResponse.fromPayload({
        code: "0",
        provider_reference: "wire",
        providerReference: "legacy",
      }).providerReference,
    ).toBe("wire");
  });

  it("does not allow mutation to make derived outcomes stale", () => {
    const response = CallbackResponse.fromPayload(seeds.callbackSucceeded);
    expect(Reflect.set(response.code, "value", 1)).toBe(false);
    expect(Reflect.set(response, "successful", false)).toBe(false);
    expect(response.code.isSuccessful()).toBe(true);
    expect(response.isSuccessful()).toBe(true);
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
      const response =
        method === "mobile"
          ? await client.mobile(new MobileRequest(mobile))
          : await client.card(new CardRequest(card));
      expect(response.isAccepted()).toBe(false);
      expect(response.orderNumber).toBeNull();
    },
  );

  it("preserves the legacy payout protocol at its explicit endpoint", async () => {
    respond(seeds.mobileAccepted);
    const response = await client.payout(new PayoutRequest(mobile));
    expect(response.isAccepted()).toBe(true);
    expect(http).toHaveBeenCalledWith(
      `${BaseUrl.production().payout}/merchantPayOutService`,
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
      new Credential({ merchant: "TEST", token: "test-token" }),
      new BaseUrl({
        payment: "http://localhost:8080/payments/api/rest/v1/",
        check: "http://localhost:8080/checks/api/rest/v1/",
        payout: "http://localhost:8080/payouts/api/rest/v1/",
      }),
      http,
    );
    respond({ code: "1" });
    await local.card(new CardRequest(card));
    await local.mobile(new MobileRequest(mobile));
    await local.payout(new PayoutRequest(mobile));
    await local.check("order");
    expect(http.mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:8080/payments/api/rest/v1/paymentService",
      "http://localhost:8080/payments/api/rest/v1/paymentService",
      "http://localhost:8080/payouts/api/rest/v1/merchantPayOutService",
      "http://localhost:8080/checks/api/rest/v1/check/order",
    ]);
  });

  it("rejects invalid and obsolete request inputs before any HTTP call", async () => {
    expect(() => new MobileRequest({ ...mobile, amount: -1 })).toThrow();
    expect(() => new MobileRequest({ ...mobile, phone: "243" })).toThrow();
    expect(() => new MobileRequest({ ...mobile, phone: "abcdefghijkl" })).toThrow();
    expect(() => new CardRequest({ ...card, reference: "   " })).toThrow();
    expect(() => new MobileRequest({ ...mobile, callbackUrl: "   " })).toThrow();
    expect(() => new CardRequest({ ...card, approveUrl: "   " })).toThrow();
    expect(() => new CardRequest({ ...card, reference: "" })).toThrow();
    expect(() => new PayoutRequest({ ...mobile, amount: 0 })).toThrow();
    expect(
      () => new MobileRequest({ ...mobile, description: "removed" } as MobileRequestInput),
    ).toThrow();
    expect(
      () => new MobileRequest({ ...mobile, approveUrl: card.approveUrl } as MobileRequestInput),
    ).toThrow();
    expect(
      () => new CardRequest({ ...card, homeUrl: "http://localhost" } as CardRequestInput),
    ).toThrow();
    expect(
      () => new CardRequest({ ...card, description: "removed" } as CardRequestInput),
    ).toThrow();
    await expect(client.check("")).rejects.toThrow("order number");
    await expect(client.check("   ")).rejects.toThrow("order number");
    await expect(client.check(".")).rejects.toThrow("order number");
    await expect(client.check("..")).rejects.toThrow("order number");
    expect(http).not.toHaveBeenCalled();
  });

  it("accepts references longer than the legacy card cap", async () => {
    respond(seeds.cardAccepted);
    const response = await client.card(
      new CardRequest({ ...card, reference: "corporate-reference-".repeat(3) }),
    );
    expect(response.isAccepted()).toBe(true);
  });

  it("keeps callback validation errors distinct from network failures", () => {
    try {
      CallbackResponse.fromPayload({ code: "bad", amount: "bad" });
      expect.unreachable("Invalid callback must be rejected");
    } catch (error) {
      expect(error).not.toBeInstanceOf(NetworkException);
      expect(error).toHaveProperty("name", "ZodError");
    }
  });
});
