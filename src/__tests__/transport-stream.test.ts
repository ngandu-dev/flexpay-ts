import { createServer } from "node:http";

import { expect, it } from "vitest";

import { Client } from "../index";

it("closes an unfinished redirect response without losing its HTTP error", async () => {
  let responseClosed = false;
  let requests = 0;
  let receivedResponse: Response | undefined;
  const server = createServer((_request, response) => {
    requests++;
    response.on("close", () => {
      responseClosed = true;
    });
    response.writeHead(307, {
      Location: "http://127.0.0.1/unused",
      "Content-Type": "text/plain",
    });
    response.write("This redirect response intentionally remains open.");
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();

    if (address === null || typeof address === "string") {
      throw new Error("The loopback server did not acquire a TCP port");
    }

    const baseUrl = `http://127.0.0.1:${address.port}`;
    const client = new Client(
      { merchant: "TESTMERCHANT", token: "test-token" },
      { payment: baseUrl, check: baseUrl, payout: baseUrl },
      async (url, options) => {
        receivedResponse = await fetch(url, options);

        return receivedResponse;
      },
    );

    await expect(client.check("order")).rejects.toMatchObject({
      type: "unexpected_redirect",
      status: 307,
    });
    await expect.poll(() => responseClosed, { timeout: 1_000 }).toBe(true);
    expect(receivedResponse?.status).toBe(307);
    expect(requests).toBe(1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
