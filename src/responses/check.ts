import { z } from "zod";

import { StatusSchema } from "../status";
import { TransactionSchema } from "./transaction";

const PayloadSchema = z.object({
  code: StatusSchema,
  message: z.string().optional().default(""),
  transaction: TransactionSchema.nullable().optional().default(null),
});

type Payload = z.output<typeof PayloadSchema>;

/** Combines lookup acceptance with the nested Transaction outcome; a missing transaction cannot succeed. */
export class CheckResponse {
  static readonly schema = PayloadSchema.transform((value) => new CheckResponse(value));

  readonly code: Payload["code"];

  readonly message: Payload["message"];

  readonly transaction: Payload["transaction"];

  private constructor(value: Payload) {
    this.code = value.code;
    this.message = value.message;
    this.transaction = value.transaction;

    Object.freeze(this);
  }

  static fromPayload(payload: unknown): CheckResponse {
    return CheckResponse.schema.parse(payload);
  }

  isSuccessful(): boolean {
    return this.code.isSuccessful() && this.transaction?.isSuccessful() === true;
  }
}

export const CheckResponseSchema = CheckResponse.schema;
