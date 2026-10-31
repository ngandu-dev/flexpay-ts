import { describe, expect, it, vi } from "vitest";

import { BaseUrl, BaseUrlSchema, Client, Credential, CredentialSchema } from "../index";

const local = {
  payment: " http://localhost:8080/payment/api/rest/v1/// ",
  check: "http://[::1]:8080/check/api/rest/v1/",
  payout: "http://localhost:8080/payout/api/rest/v1/",
};
describe("explicit client configuration", () => {
  it("exports frozen production prefixes without selecting them implicitly", () => {
    expect(BaseUrl.production()).toMatchObject({
      payment: "https://corporateapi.flexpay.cd/api/rest/v1",
      check: "https://apicheck.flexpaie.com/api/rest/v1",
      payout: "https://backend.flexpay.cd/api/rest/v1",
    });
    expect(Object.isFrozen(BaseUrl.production())).toBe(true);
    expect(() => BaseUrlSchema.parse(undefined)).toThrow();
    expect(() => BaseUrlSchema.parse({ payment: local.payment, check: local.check })).toThrow();
  });

  it("uses one validated sandbox prefix for all services", () => {
    expect(BaseUrl.sandbox("http://localhost:8080/api/rest/v1/")).toMatchObject({
      payment: "http://localhost:8080/api/rest/v1",
      check: "http://localhost:8080/api/rest/v1",
      payout: "http://localhost:8080/api/rest/v1",
    });
    expect(() => BaseUrl.sandbox("/relative")).toThrow("Base URLs");
  });

  it("normalizes and freezes all three prefixes", () => {
    const config = BaseUrlSchema.parse(local);
    expect(config).toEqual({
      payment: "http://localhost:8080/payment/api/rest/v1",
      check: "http://[::1]:8080/check/api/rest/v1",
      payout: "http://localhost:8080/payout/api/rest/v1",
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it("rejects extra and obsolete configuration properties", () => {
    expect(() => BaseUrlSchema.parse({ ...local, apiBaseUrl: local.payment })).toThrow();
    expect(() => BaseUrlSchema.parse({ ...local, cardBaseUrl: local.payment })).toThrow();
    expect(() => BaseUrlSchema.parse({ ...local, env: "prod" })).toThrow();
  });

  it.each([
    "",
    " ",
    "/relative",
    "localhost:8080",
    "http:localhost",
    "ftp://localhost/api",
    "http://localhost:invalid",
    "http://user:password@localhost/api",
    "http://localhost/api?token=1",
    "http://localhost/api#fragment",
    "http://localhost/api?",
    "http://localhost/api#",
    "http://local\nhost/api",
    "http://localhost/a\tb",
    "http://localhost/a b",
    "http://localhost/\\path",
  ])("rejects invalid prefix %j", (prefix) => {
    for (const service of ["payment", "check", "payout"]) {
      expect(() => BaseUrlSchema.parse({ ...local, [service]: prefix })).toThrow("Base URLs");
    }
  });

  it("validates and freezes credentials at construction", () => {
    const credential = CredentialSchema.parse({ merchant: "TESTMERCHANT", token: "test-token" });
    expect(Object.isFrozen(credential)).toBe(true);
    expect(
      () => new Client(new Credential({ merchant: "", token: "test-token" }), new BaseUrl(local)),
    ).toThrow();
    expect(
      () => new Client(new Credential({ merchant: "TESTMERCHANT", token: "" }), new BaseUrl(local)),
    ).toThrow();
    expect(
      () => new Client(new Credential({ merchant: "  ", token: "test-token" }), new BaseUrl(local)),
    ).toThrow();
    expect(
      () =>
        new Client(new Credential({ merchant: "TESTMERCHANT", token: "  " }), new BaseUrl(local)),
    ).toThrow();
  });

  it("keeps immutable configuration snapshots when caller objects change", async () => {
    const credential = { merchant: "TESTMERCHANT", token: "test-token" };
    const urls = { ...local };
    const http = vi.fn().mockResolvedValue(Response.json({ code: "1" }));
    const client = new Client(new Credential(credential), new BaseUrl(urls), http);
    credential.token = "changed-token";
    credential.merchant = "CHANGED";
    urls.check = "http://localhost:9999";
    await client.check("order");
    expect(http).toHaveBeenCalledWith(
      "http://[::1]:8080/check/api/rest/v1/check/order",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
      }),
    );
  });
});
