import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BaseUrl, CardRequest, Client, ClientException, Credential, MobileRequest } from "../index";
import callbackValidation from "./fixtures/provider-callback-validation.json";
import observed from "./fixtures/provider-rejections.json";

function respond(body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status: observed.context.httpStatus,
        headers: { "Content-Type": observed.context.contentType },
      }),
    ),
  );
}
describe("provider rejection responses observed on 2026-10-29", () => {
  let client: Client;

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected fetch")));
    client = new Client(
      new Credential({ merchant: "TESTMERCHANT", token: "test-token" }),
      BaseUrl.production(),
      (url, options) => fetch(url, options),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses the observed mobile rejection and preserves its empty order number", async () => {
    respond(observed.mobile);
    const response = await client.mobile(
      new MobileRequest({
        amount: 10,
        currency: "USD",
        phone: "243810000001",
        reference: "provider-rejection-mobile",
        callbackUrl: "http://localhost:9000/callback",
      }),
    );
    expect(response.code.value).toBe(1);
    expect(response.message).toBe(observed.mobile.message);
    expect(response.orderNumber).toBe("");
    expect(response).not.toHaveProperty("url");
    expect(response.isAccepted()).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("parses the observed card rejection without requiring a redirect URL", async () => {
    respond(observed.card);
    const response = await client.card(
      new CardRequest({
        amount: 10,
        currency: "USD",
        reference: "provider-rejection-card",
        callbackUrl: "http://localhost:9000/callback",
        approveUrl: "http://localhost:9000/approve",
        cancelUrl: "http://localhost:9000/cancel",
        declineUrl: "http://localhost:9000/decline",
      }),
    );
    expect(response.code.value).toBe(1);
    expect(response.message).toBe(observed.card.message);
    expect(response.orderNumber).toBe("");
    expect(response.url).toBeNull();
    expect(response.isAccepted()).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(["mobile", "card"] as const)(
    "parses the observed amount rejection for %s without interpreting it as acceptance",
    async (method) => {
      respond(callbackValidation.amountRejection.response);
      const request = {
        amount: 10,
        currency: "USD" as const,
        reference: "provider-amount-rejection",
        callbackUrl: "http://localhost:9000/callback",
      };
      const response =
        method === "mobile"
          ? await client.mobile(new MobileRequest({ ...request, phone: "243810000001" }))
          : await client.card(
              new CardRequest({
                ...request,
                approveUrl: "http://localhost:9000/approve",
                cancelUrl: "http://localhost:9000/cancel",
                declineUrl: "http://localhost:9000/decline",
              }),
            );
      expect(response.code.value).toBe(1);
      expect(response.message).toBe("The amount value must be a positive number greater than 0");
      expect(response.orderNumber).toBe("");
      expect(response.isAccepted()).toBe(false);
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("preserves the observed HTML 403 classification without including the body in its message", async () => {
    const { body, httpStatus, contentType } = callbackValidation.forbidden;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(body, {
          status: httpStatus,
          headers: { "Content-Type": contentType },
        }),
      ),
    );
    const result = client.card(
      new CardRequest({
        amount: 10,
        currency: "USD",
        reference: "provider-html-rejection",
        callbackUrl: "http://localhost:9000/callback",
        approveUrl: "http://localhost:9000/approve",
        cancelUrl: "http://localhost:9000/cancel",
        declineUrl: "http://localhost:9000/decline",
      }),
    );
    await expect(result).rejects.toBeInstanceOf(ClientException);
    await expect(result).rejects.toMatchObject({
      status: 403,
      type: "invalid_response",
      message: expect.stringContaining("text/html;charset=utf-8"),
    });
    await expect(result).rejects.not.toThrow("<!doctype html>");
    await expect(result).rejects.not.toThrow("Apache Tomcat");
    await expect(result).rejects.not.toThrow("Forbidden");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("parses the observed unknown-order response as a failed check", async () => {
    respond(observed.check);
    const response = await client.check(observed.context.orderNumber);
    expect(response.code.value).toBe(1);
    expect(response.message).toBe(observed.check.message);
    expect(response.transaction).toBeNull();
    expect(response.isSuccessful()).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
