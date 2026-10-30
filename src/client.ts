import { BaseUrl, Credential } from "./configuration";
import { CardRequest, MobileRequest, PayoutRequest } from "./requests";
import { CardResponse, CheckResponse, MobileResponse, PayoutResponse } from "./responses";
import { HttpTransport } from "./transport";

/** Coordinates explicit payment operations using validated configuration and the HTTP transport. */
export class Client {
  private readonly baseUrl: BaseUrl;
  private readonly transport: HttpTransport;

  constructor(
    credential: Credential,
    baseUrl: BaseUrl,
    fetch: typeof globalThis.fetch = globalThis.fetch,
  ) {
    if (!(credential instanceof Credential) || !(baseUrl instanceof BaseUrl)) {
      throw new TypeError("Client requires Credential and BaseUrl instances");
    }

    this.baseUrl = baseUrl;
    this.transport = new HttpTransport(credential, fetch);
  }

  async mobile(request: MobileRequest): Promise<MobileResponse> {
    if (!(request instanceof MobileRequest)) {
      throw new TypeError("mobile requires a MobileRequest instance");
    }

    return this.transport.request(
      "POST",
      `${this.baseUrl.payment}/paymentService`,
      MobileResponse.schema,
      request.toPayload(),
    );
  }

  async card(request: CardRequest): Promise<CardResponse> {
    if (!(request instanceof CardRequest)) {
      throw new TypeError("card requires a CardRequest instance");
    }

    return this.transport.request(
      "POST",
      `${this.baseUrl.payment}/paymentService`,
      CardResponse.schema,
      request.toPayload(),
    );
  }

  async payout(request: PayoutRequest): Promise<PayoutResponse> {
    if (!(request instanceof PayoutRequest)) {
      throw new TypeError("payout requires a PayoutRequest instance");
    }

    return this.transport.request(
      "POST",
      `${this.baseUrl.payout}/merchantPayOutService`,
      PayoutResponse.schema,
      request.toPayload(),
    );
  }

  async check(orderNumber: string): Promise<CheckResponse> {
    if (
      typeof orderNumber !== "string" ||
      orderNumber.trim() === "" ||
      orderNumber === "." ||
      orderNumber === ".."
    ) {
      throw new Error("The order number must be nonempty and cannot be a dot segment");
    }

    return this.transport.request(
      "GET",
      `${this.baseUrl.check}/check/${encodeURIComponent(orderNumber)}`,
      CheckResponse.schema,
    );
  }
}
