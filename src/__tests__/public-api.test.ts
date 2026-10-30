import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";

import * as api from "../index";
import {
  BaseUrl,
  type BaseUrlInput,
  CallbackResponse,
  CallbackResponseSchema,
  CardRequest,
  type CardRequestInput,
  CardResponse,
  CheckResponse,
  Client,
  Credential,
  type CredentialInput,
  type Currency,
  CurrencySchema,
  MobileRequest,
  type MobileRequestInput,
  MobileResponse,
  PayoutRequest,
  type PayoutRequestInput,
  PayoutResponse,
  Status,
  StatusSchema,
  Transaction,
} from "../index";

describe("public API", () => {
  it("exports operation objects without compatibility aliases", () => {
    for (const value of [
      Client,
      BaseUrl,
      Credential,
      MobileRequest,
      CardRequest,
      PayoutRequest,
      MobileResponse,
      CardResponse,
      PayoutResponse,
      CheckResponse,
      CallbackResponse,
      Transaction,
    ]) {
      expect(value).toBeTypeOf("function");
    }
    for (const removed of ["Environment", "Type", "productionBaseUrl", "parseCallback"]) {
      expect(api).not.toHaveProperty(removed);
    }
    expect(Client.prototype).not.toHaveProperty("pay");
    expect(Client.prototype).not.toHaveProperty("isSuccessful");
    expect(Client.prototype).not.toHaveProperty("handleCallback");
    expect(CallbackResponse.fromPayload({ code: "0" })).toBeInstanceOf(CallbackResponse);
  });

  it("retains schema-inferred inputs and Status-only fields", () => {
    expectTypeOf<Currency>().toEqualTypeOf<z.infer<typeof CurrencySchema>>();
    expectTypeOf<Currency>().toEqualTypeOf<"USD" | "CDF">();
    expectTypeOf<BaseUrlInput>().toEqualTypeOf<
      Readonly<{ payment: string; check: string; payout: string }>
    >();
    expectTypeOf<CredentialInput>().toEqualTypeOf<Readonly<{ merchant: string; token: string }>>();
    expectTypeOf<MobileResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<CardResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<PayoutResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<CallbackResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<CheckResponse["code"]>().toEqualTypeOf<Status>();
    expectTypeOf<Transaction["status"]>().toEqualTypeOf<Status>();
    expectTypeOf<ReturnType<MobileResponse["isAccepted"]>>().toEqualTypeOf<boolean>();
    expectTypeOf<ReturnType<CheckResponse["isSuccessful"]>>().toEqualTypeOf<boolean>();
    expectTypeOf<z.output<typeof CallbackResponseSchema>>().toEqualTypeOf<CallbackResponse>();
    expectTypeOf<MobileRequestInput>().toBeObject();
    expectTypeOf<CardRequestInput>().toBeObject();
    expectTypeOf<PayoutRequestInput>().toBeObject();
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
