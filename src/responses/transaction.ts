import { z } from "zod";

import { CurrencySchema } from "../requests";
import { StatusSchema } from "../status";
import { AmountSchema, NullableStringSchema } from "./payload";

const PayloadSchema = z.object({
  amount: AmountSchema,
  amountCustomer: AmountSchema,
  channel: NullableStringSchema,
  createdAt: z.string(),
  currency: CurrencySchema,
  orderNumber: NullableStringSchema,
  reference: z.string(),
  status: StatusSchema,
});

type Payload = z.output<typeof PayloadSchema>;

/** Preserves transaction reporting fields and asks Status whether collection succeeded. */
export class Transaction {
  static readonly schema = PayloadSchema.transform((value) => new Transaction(value));

  readonly amount: Payload["amount"];

  readonly amountCustomer: Payload["amountCustomer"];

  readonly channel: Payload["channel"];

  readonly createdAt: Payload["createdAt"];

  readonly currency: Payload["currency"];

  readonly orderNumber: Payload["orderNumber"];

  readonly reference: Payload["reference"];

  readonly status: Payload["status"];

  private constructor(value: Payload) {
    this.amount = value.amount;
    this.amountCustomer = value.amountCustomer;
    this.channel = value.channel;
    this.createdAt = value.createdAt;
    this.currency = value.currency;
    this.orderNumber = value.orderNumber;
    this.reference = value.reference;
    this.status = value.status;

    Object.freeze(this);
  }

  static fromPayload(payload: unknown): Transaction {
    return Transaction.schema.parse(payload);
  }

  isSuccessful(): boolean {
    return this.status.isSuccessful();
  }
}

export const TransactionSchema = Transaction.schema;
