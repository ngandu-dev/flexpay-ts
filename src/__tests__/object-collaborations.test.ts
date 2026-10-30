import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";

import {
  BaseUrl,
  CallbackResponse,
  CardRequest,
  CardResponse,
  CheckResponse,
  Client,
  Credential,
  MobileRequest,
  type MobileRequestInput,
  MobileResponse,
  MobileResponseSchema,
  PayoutRequest,
  PayoutResponse,
  Status,
  Transaction,
} from "../index";
import seeds from "./fixtures/corporate.json";

const input = {
  amount: 10,
  currency: "USD",
  phone: "243810000001",
  reference: "shared-request",
  callbackUrl: "https://merchant.example/callback",
} satisfies MobileRequestInput;

describe("object collaborations", () => {
  it("reuses one validated request across merchants without retaining credentials", async () => {
    const draft = { ...input };
    const request = new MobileRequest(draft);
    const http = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json(seeds.mobileAccepted));
    const first = new Client(
      new Credential({ merchant: "FIRST", token: "first-token" }),
      BaseUrl.production(),
      http,
    );
    const second = new Client(
      new Credential({ merchant: "SECOND", token: "second-token" }),
      BaseUrl.production(),
      http,
    );

    draft.amount = 500;
    const payload = request.toPayload();
    payload.amount = 1000;

    const responses = await Promise.all([first.mobile(request), second.mobile(request)]);

    expect(request.amount).toBe(10);
    expect(Object.isFrozen(request)).toBe(true);
    expect(Reflect.set(request, "amount", 1)).toBe(false);
    expect(request.toPayload()).not.toHaveProperty("merchant");
    expect(request.toPayload()).not.toHaveProperty("token");

    for (const [index, merchant] of ["FIRST", "SECOND"].entries()) {
      const options = http.mock.calls[index]?.[1];
      expect(options?.body).toBe(JSON.stringify({ merchant, ...request.toPayload() }));
      expect(options?.headers).toMatchObject({
        Authorization: `Bearer ${merchant.toLowerCase()}-token`,
      });
      expect(responses[index]).toBeInstanceOf(MobileResponse);
      expect(responses[index]?.isAccepted()).toBe(true);
    }
  });

  it("rejects plain configuration and requests from JavaScript before HTTP", async () => {
    const http = vi.fn<typeof globalThis.fetch>();
    const credential = new Credential({ merchant: "TEST", token: "test-token" });
    const urls = BaseUrl.production();

    expect(() =>
      Reflect.construct(Client, [{ merchant: "TEST", token: "test-token" }, urls, http]),
    ).toThrow(TypeError);
    expect(() =>
      Reflect.construct(Client, [
        credential,
        { payment: urls.payment, check: urls.check, payout: urls.payout },
        http,
      ]),
    ).toThrow(TypeError);

    const client = new Client(credential, urls, http);

    for (const method of [client.mobile, client.card, client.payout]) {
      await expect(Reflect.apply(method, client, [input])).rejects.toThrow(TypeError);
    }

    await expect(Reflect.apply(client.mobile, client, [new PayoutRequest(input)])).rejects.toThrow(
      TypeError,
    );
    expect(http).not.toHaveBeenCalled();
  });

  it("keeps operation classes distinct and async return types precise", () => {
    expectTypeOf<Client["mobile"]>().parameter(0).toEqualTypeOf<MobileRequest>();
    expectTypeOf<Client["card"]>().parameter(0).toEqualTypeOf<CardRequest>();
    expectTypeOf<Client["payout"]>().parameter(0).toEqualTypeOf<PayoutRequest>();
    expectTypeOf<Client["mobile"]>().returns.toEqualTypeOf<Promise<MobileResponse>>();
    expectTypeOf<Client["card"]>().returns.toEqualTypeOf<Promise<CardResponse>>();
    expectTypeOf<Client["payout"]>().returns.toEqualTypeOf<Promise<PayoutResponse>>();
    expectTypeOf<Client["check"]>().returns.toEqualTypeOf<Promise<CheckResponse>>();
    expectTypeOf<PayoutRequest>().not.toExtend<MobileRequest>();
    expectTypeOf<MobileRequestInput>().not.toExtend<MobileRequest>();
  });

  it("composes response schemas without losing class methods or inferred types", () => {
    const responses = z.array(MobileResponseSchema).parse([seeds.mobileAccepted, seeds.rejected]);

    expectTypeOf(responses).toEqualTypeOf<MobileResponse[]>();
    expect(responses[0]).toBeInstanceOf(MobileResponse);
    expect(responses.map((response) => response.isAccepted())).toEqual([true, false]);
    expect(responses[0]?.code).toBeInstanceOf(Status);
  });

  it("keeps response and transaction decisions on their owning objects", () => {
    const response = CheckResponse.fromPayload(seeds.checkSucceeded);
    const declined = Transaction.fromPayload(seeds.checkUnknown.transaction);

    expect(response).toBeInstanceOf(CheckResponse);
    expect(response.transaction).toBeInstanceOf(Transaction);
    expect(response.transaction?.isSuccessful()).toBe(true);
    expect(response.isSuccessful()).toBe(true);
    expect(declined.status.value).toBe(987);
    expect(declined.isSuccessful()).toBe(false);
    expect(CardResponse.fromPayload(seeds.cardAccepted).isAccepted()).toBe(true);
    expect(PayoutResponse.fromPayload(seeds.rejected).isAccepted()).toBe(false);
    expect(CallbackResponse.fromPayload(seeds.callbackSucceeded).isSuccessful()).toBe(true);
  });

  it("serializes response data without derived outcome flags", () => {
    const response = MobileResponse.fromPayload(seeds.mobileAccepted);
    const stored = JSON.parse(JSON.stringify(response));

    expect(stored).toEqual({
      code: { value: 0 },
      message: response.message,
      orderNumber: response.orderNumber,
    });
    expect(stored).not.toHaveProperty("accepted");
    expect(response).not.toHaveProperty("accepted");
    expect(CallbackResponse.fromPayload(seeds.callbackSucceeded)).not.toHaveProperty("successful");
  });
});
