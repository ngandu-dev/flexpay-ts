import { z } from "zod";

export const CurrencySchema = z.enum(["USD", "CDF"]);

export type Currency = z.infer<typeof CurrencySchema>;

const BaseRequestSchema = z.strictObject({
  amount: z.number().finite().gt(0, "The transaction amount should be greater than 0"),
  currency: CurrencySchema,
  reference: z
    .string()
    .refine((value) => value.trim() !== "", "The transaction reference is mandatory"),
  callbackUrl: z
    .string()
    .refine((value) => value.trim() !== "", "The callback URL must be provided"),
});

export const MobileRequestSchema = BaseRequestSchema.extend({
  phone: z.string().regex(/^\d{12}$/, "The phone number must contain 12 digits, eg: 243123456789"),
}).readonly();

export const CardRequestSchema = BaseRequestSchema.extend({
  approveUrl: z
    .string()
    .refine((value) => value.trim() !== "", "The redirect URL must be provided"),
  cancelUrl: z.string().refine((value) => value.trim() !== "", "The redirect URL must be provided"),
  declineUrl: z
    .string()
    .refine((value) => value.trim() !== "", "The redirect URL must be provided"),
}).readonly();

export const PayoutRequestSchema = BaseRequestSchema.extend({
  phone: z.string().regex(/^\d{12}$/, "The phone number must contain 12 digits, eg: 243123456789"),
}).readonly();

export type MobileRequestInput = z.input<typeof MobileRequestSchema>;

export type CardRequestInput = z.input<typeof CardRequestSchema>;

export type PayoutRequestInput = z.input<typeof PayoutRequestSchema>;

/** Validates mobile inputs and encodes the credential-free provider payload. */
export class MobileRequest {
  readonly #data: MobileRequestInput;

  constructor(input: MobileRequestInput) {
    this.#data = MobileRequestSchema.parse(input);
    Object.freeze(this);
  }

  get amount() {
    return this.#data.amount;
  }

  get reference() {
    return this.#data.reference;
  }

  get currency() {
    return this.#data.currency;
  }

  get callbackUrl() {
    return this.#data.callbackUrl;
  }

  get phone() {
    return this.#data.phone;
  }

  toPayload() {
    return {
      type: "1",
      amount: this.amount,
      currency: this.currency,
      phone: this.phone,
      reference: this.reference,
      callback_url: this.callbackUrl,
    };
  }
}

/** Validates card inputs and encodes the credential-free provider payload. */
export class CardRequest {
  readonly #data: CardRequestInput;

  constructor(input: CardRequestInput) {
    this.#data = CardRequestSchema.parse(input);
    Object.freeze(this);
  }

  get amount() {
    return this.#data.amount;
  }

  get reference() {
    return this.#data.reference;
  }

  get currency() {
    return this.#data.currency;
  }

  get callbackUrl() {
    return this.#data.callbackUrl;
  }

  get approveUrl() {
    return this.#data.approveUrl;
  }

  get cancelUrl() {
    return this.#data.cancelUrl;
  }

  get declineUrl() {
    return this.#data.declineUrl;
  }

  toPayload() {
    return {
      type: "2",
      amount: this.amount,
      currency: this.currency,
      reference: this.reference,
      callback_url: this.callbackUrl,
      approve_url: this.approveUrl,
      cancel_url: this.cancelUrl,
      decline_url: this.declineUrl,
    };
  }
}

/** Validates payout inputs and encodes the credential-free provider payload. */
export class PayoutRequest {
  readonly #data: PayoutRequestInput;

  constructor(input: PayoutRequestInput) {
    this.#data = PayoutRequestSchema.parse(input);
    Object.freeze(this);
  }

  get amount() {
    return this.#data.amount;
  }

  get reference() {
    return this.#data.reference;
  }

  get currency() {
    return this.#data.currency;
  }

  get callbackUrl() {
    return this.#data.callbackUrl;
  }

  get phone() {
    return this.#data.phone;
  }

  toPayload() {
    return {
      type: 1,
      amount: this.amount,
      currency: this.currency,
      phone: this.phone,
      reference: this.reference,
      callbackUrl: this.callbackUrl,
    };
  }
}
