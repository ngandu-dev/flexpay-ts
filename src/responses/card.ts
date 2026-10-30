import { z } from "zod";

import { InitiationPayloadSchema, NullableStringSchema } from "./payload";

const PayloadSchema = InitiationPayloadSchema.extend({ url: NullableStringSchema });

type Payload = z.output<typeof PayloadSchema>;

/** Reports request acceptance; completion must be established by a callback or check. */
export class CardResponse {
  static readonly schema = PayloadSchema.transform((value) => new CardResponse(value));

  readonly code: Payload["code"];

  readonly message: Payload["message"];

  readonly orderNumber: Payload["orderNumber"];

  readonly url: Payload["url"];

  private constructor(value: Payload) {
    this.code = value.code;
    this.message = value.message;
    this.orderNumber = value.orderNumber;
    this.url = value.url;

    Object.freeze(this);
  }

  static fromPayload(payload: unknown): CardResponse {
    return CardResponse.schema.parse(payload);
  }

  isAccepted(): boolean {
    return this.code.isSuccessful();
  }
}

export const CardResponseSchema = CardResponse.schema;
