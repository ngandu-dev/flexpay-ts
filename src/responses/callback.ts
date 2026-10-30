import { z } from "zod";

import { CurrencySchema } from "../requests";
import { StatusSchema } from "../status";
import { AmountSchema, NullableStringSchema } from "./payload";

const PayloadSchema = z
  .object({
    code: StatusSchema,
    message: z.string().optional().default(""),
    orderNumber: NullableStringSchema,
    reference: NullableStringSchema,
    provider_reference: NullableStringSchema,
    amount: AmountSchema.nullable().optional().default(null),
    amountCustomer: AmountSchema.nullable().optional().default(null),
    phone: NullableStringSchema,
    currency: CurrencySchema.nullable().optional().default(null),
    createdAt: NullableStringSchema,
    channel: NullableStringSchema,
  })
  .transform(({ provider_reference, ...value }) => ({
    ...value,
    providerReference: provider_reference,
  }));

type Payload = z.output<typeof PayloadSchema>;

/** Parses callback claims without authenticating the sender or authorizing fulfillment. */
export class CallbackResponse {
  static readonly schema = PayloadSchema.transform((value) => new CallbackResponse(value));

  readonly code: Payload["code"];

  readonly message: Payload["message"];

  readonly orderNumber: Payload["orderNumber"];

  readonly reference: Payload["reference"];

  readonly providerReference: Payload["providerReference"];

  readonly amount: Payload["amount"];

  readonly amountCustomer: Payload["amountCustomer"];

  readonly phone: Payload["phone"];

  readonly currency: Payload["currency"];

  readonly createdAt: Payload["createdAt"];

  readonly channel: Payload["channel"];

  private constructor(value: Payload) {
    this.code = value.code;
    this.message = value.message;
    this.orderNumber = value.orderNumber;
    this.reference = value.reference;
    this.providerReference = value.providerReference;
    this.amount = value.amount;
    this.amountCustomer = value.amountCustomer;
    this.phone = value.phone;
    this.currency = value.currency;
    this.createdAt = value.createdAt;
    this.channel = value.channel;

    Object.freeze(this);
  }

  static fromPayload(payload: unknown): CallbackResponse {
    return CallbackResponse.schema.parse(payload);
  }

  isSuccessful(): boolean {
    return this.code.isSuccessful();
  }
}

export const CallbackResponseSchema = CallbackResponse.schema;
