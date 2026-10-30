import { expect, it, vi } from "vitest";

import { BaseUrl, Client, Credential, Status } from "../index";
import observed from "./fixtures/provider-existing-order.json";

it("parses an observed existing-order lookup without treating its status 4 as payment success", async () => {
  const http = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    Response.json(observed.response, {
      status: observed.context.httpStatus,
      headers: { "Content-Type": observed.context.contentType },
    }),
  );
  const client = new Client(
    new Credential({ merchant: "TESTMERCHANT", token: "test-token" }),
    BaseUrl.production(),
    http,
  );
  const response = await client.check(observed.context.orderNumber);
  expect(response.code).toBeInstanceOf(Status);
  expect(response.code.value).toBe(0);
  expect(response.code.isSuccessful()).toBe(true);
  expect(response.message).toBe(observed.response.message);
  expect(response.isSuccessful()).toBe(false);
  expect(response.transaction).toEqual({
    reference: "OBSERVED-CARD-ORDER",
    amount: 1,
    amountCustomer: 1.02,
    currency: "USD",
    createdAt: "2026-01-02 03:04:05",
    status: expect.any(Status),
    channel: "visa",
    orderNumber: null,
  });
  expect(response.transaction?.status.value).toBe(4);
  expect(response.transaction?.status.isSuccessful()).toBe(false);
  expect(response.transaction?.status.isFailure()).toBe(false);
  expect(http).toHaveBeenCalledTimes(1);
});
