import { z } from "zod";

import { InitiationPayloadSchema } from "./payload";

const PayloadSchema = InitiationPayloadSchema;

type Payload = z.output<typeof PayloadSchema>;

/** Reports request acceptance; completion must be established by a callback or check. */
export class MobileResponse {
  static readonly schema = PayloadSchema.transform((value) => new MobileResponse(value));

  readonly code: Payload["code"];

  readonly message: Payload["message"];

  readonly orderNumber: Payload["orderNumber"];

  private constructor(value: Payload) {
    this.code = value.code;
    this.message = value.message;
    this.orderNumber = value.orderNumber;

    Object.freeze(this);
  }

  static fromPayload(payload: unknown): MobileResponse {
    return MobileResponse.schema.parse(payload);
  }

  isAccepted(): boolean {
    return this.code.isSuccessful();
  }
}

export const MobileResponseSchema = MobileResponse.schema;
