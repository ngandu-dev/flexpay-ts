import { z } from "zod";

const EndpointPrefixSchema = z
  .string()
  .transform((value) => value.trim().replace(/\/+$/, ""))
  .refine(
    isEndpointPrefix,
    "Base URLs must be absolute HTTP(S) URLs without credentials, query, or fragment",
  );

export const BaseUrlSchema = z
  .strictObject({
    payment: EndpointPrefixSchema,
    check: EndpointPrefixSchema,
    payout: EndpointPrefixSchema,
  })
  .readonly();

/** Three explicit versioned endpoint prefixes, without the service path. */
export type BaseUrlInput = z.infer<typeof BaseUrlSchema>;

export const CredentialSchema = z
  .strictObject({
    merchant: z.string().refine((value) => value.trim() !== "", "Merchant cannot be empty"),
    token: z
      .string()
      .refine((value) => value.trim() !== "", "The authorization token cannot be empty"),
  })
  .readonly();

export type CredentialInput = z.infer<typeof CredentialSchema>;

/** Validates and owns the three explicit service prefixes used by Client. */
export class BaseUrl {
  readonly #data: BaseUrlInput;

  constructor(input: BaseUrlInput) {
    this.#data = BaseUrlSchema.parse(input);
    Object.freeze(this);
  }

  static production(): BaseUrl {
    return new BaseUrl({
      payment: "https://corporateapi.flexpay.cd/api/rest/v1",
      check: "https://apicheck.flexpaie.com/api/rest/v1",
      payout: "https://backend.flexpay.cd/api/rest/v1",
    });
  }

  /** Uses one FlexPay sandbox prefix for payment, check, and payout. */
  static sandbox(url: string): BaseUrl {
    return new BaseUrl({ payment: url, check: url, payout: url });
  }

  get payment() {
    return this.#data.payment;
  }

  get check() {
    return this.#data.check;
  }

  get payout() {
    return this.#data.payout;
  }
}

/** Keeps immutable merchant credentials for the authenticated transport. */
export class Credential {
  readonly #data: CredentialInput;

  constructor(input: CredentialInput) {
    this.#data = CredentialSchema.parse(input);
    Object.freeze(this);
  }

  get merchant() {
    return this.#data.merchant;
  }

  get token() {
    return this.#data.token;
  }
}

function isEndpointPrefix(value: string): boolean {
  try {
    const url = new URL(value);

    return (
      /^https?:\/\//i.test(value) &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      !value.includes("?") &&
      !value.includes("#") &&
      !/[\s\p{Cc}]/u.test(value) &&
      !value.includes("\\")
    );
  } catch {
    return false;
  }
}
