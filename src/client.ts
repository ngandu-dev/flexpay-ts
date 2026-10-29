import { type BaseUrl, BaseUrlSchema, type Credential, CredentialSchema } from "./configuration";
import {
  type CardRequest,
  CardRequestSchema,
  type MobileRequest,
  MobileRequestSchema,
  type PayoutRequest,
  PayoutRequestSchema,
  cardPayload,
  mobilePayload,
  payoutPayload,
} from "./requests";
import {
  type CardResponse,
  CardResponseSchema,
  type CheckResponse,
  CheckResponseSchema,
  type MobileResponse,
  MobileResponseSchema,
  type PayoutResponse,
  PayoutResponseSchema,
} from "./responses";
import { HttpTransport } from "./transport";

/** Coordinates explicit payment operations using validated configuration and the HTTP transport. */
export class Client {
  private readonly merchant: string;
  private readonly baseUrl: BaseUrl;
  private readonly transport: HttpTransport;

  constructor(
    credential: Credential,
    baseUrl: BaseUrl,
    fetch: typeof globalThis.fetch = globalThis.fetch,
  ) {
    const validatedCredential = CredentialSchema.parse(credential);
    this.merchant = validatedCredential.merchant;
    this.baseUrl = BaseUrlSchema.parse(baseUrl);
    this.transport = new HttpTransport(validatedCredential.token, fetch);
  }

  async mobile(request: MobileRequest): Promise<MobileResponse> {
    const body = mobilePayload(MobileRequestSchema.parse(request), this.merchant);

    return this.transport.request(
      "POST",
      `${this.baseUrl.payment}/paymentService`,
      MobileResponseSchema,
      body,
    );
  }

  async card(request: CardRequest): Promise<CardResponse> {
    const body = cardPayload(CardRequestSchema.parse(request), this.merchant);

    return this.transport.request(
      "POST",
      `${this.baseUrl.payment}/paymentService`,
      CardResponseSchema,
      body,
    );
  }

  async payout(request: PayoutRequest): Promise<PayoutResponse> {
    const body = payoutPayload(PayoutRequestSchema.parse(request), this.merchant);

    return this.transport.request(
      "POST",
      `${this.baseUrl.payout}/merchantPayOutService`,
      PayoutResponseSchema,
      body,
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
      CheckResponseSchema,
    );
  }
}
