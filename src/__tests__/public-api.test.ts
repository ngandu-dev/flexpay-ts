import { describe, expect, expectTypeOf, it } from "vitest";

import * as api from "../index";
import {
  type BaseUrl,
  BaseUrlSchema,
  type CallbackResponse,
  CallbackResponseSchema,
  type CardRequest,
  type CardResponse,
  type CheckResponse,
  Client,
  type Credential,
  CredentialSchema,
  type Currency,
  type MobileRequest,
  type MobileResponse,
  type PayoutRequest,
  type PayoutResponse,
  Status,
  StatusSchema,
  type Transaction,
  parseCallback,
  productionBaseUrl,
} from "../index";

describe("public API", () => {
  it("exports explicit configuration, operations, and callback parsing", () => {
    expect(Client).toBeTypeOf("function");
    expect(BaseUrlSchema.parse(productionBaseUrl)).toEqual(productionBaseUrl);
    expect(CredentialSchema.parse({ merchant: "TEST", token: "test-token" })).toBeDefined();
    expect(CallbackResponseSchema).toBeDefined();
    expect(parseCallback).toBeTypeOf("function");
    expect(api).not.toHaveProperty("Environment");
    expect(api).not.toHaveProperty("Type");
    expect(Client.prototype).not.toHaveProperty("pay");
    expect(Client.prototype).not.toHaveProperty("isSuccessful");
    expect(Client.prototype).not.toHaveProperty("handleCallback");
  });

  it("exports schema-derived readonly vocabulary with Status-only fields", () => {
    expectTypeOf<Currency>().toEqualTypeOf<"USD" | "CDF">();
    expectTypeOf<BaseUrl>().toEqualTypeOf<
      Readonly<{ payment: string; check: string; payout: string }>
    >();
    expectTypeOf<Credential>().toEqualTypeOf<Readonly<{ merchant: string; token: string }>>();
    expectTypeOf<MobileResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<CardResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<PayoutResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<CallbackResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<CheckResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<Transaction["status"]>().toEqualTypeOf<Status>();
    expectTypeOf<MobileResponse["accepted"]>().toEqualTypeOf<boolean>();
    expectTypeOf<CallbackResponse["successful"]>().toEqualTypeOf<boolean>();
    expectTypeOf<CheckResponse["successful"]>().toEqualTypeOf<boolean>();
    expectTypeOf<MobileRequest>().toBeObject();
    expectTypeOf<CardRequest>().toBeObject();
    expectTypeOf<PayoutRequest>().toBeObject();
  });

  it.each([0, "0", 1, "1", 2, "987", -1])(
    "preserves provider code %j in immutable Status",
    (value) => {
      const status = StatusSchema.parse(value);

      expect(status).toBeInstanceOf(Status);
      expect(status.value).toBe(Number(value));
      expect(status.isSuccessful()).toBe(Number(value) === 0);
      expect(status.isFailure()).toBe(Number(value) === 1);
      expect(Object.isFrozen(status)).toBe(true);
    },
  );

  it.each(["", " ", "00", "-0", "success", 0.5, null, true, Number.POSITIVE_INFINITY])(
    "rejects invalid provider status %j",
    (value) => {
      expect(() => StatusSchema.parse(value)).toThrow();
    },
  );

  it.each([0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    "guards direct Status construction for %j",
    (value) => {
      expect(() => new Status(value)).toThrow("safe integer");
    },
  );
});
