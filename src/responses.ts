import { z } from "zod";

import { CurrencySchema } from "./requests";
import { StatusSchema } from "./status";

const AmountSchema = z.union([
  z.number().finite(),
  z.string().trim().min(1).transform(Number).pipe(z.number().finite()),
]);

const NullableStringSchema = z.string().nullable().optional().default(null);

const InitiationSchema = z.object({
  code: StatusSchema,
  message: z.string().optional().default(""),
  orderNumber: NullableStringSchema,
});

export const MobileResponseSchema = InitiationSchema.transform((value) => ({
  ...value,
  accepted: value.code.isSuccessful(),
})).readonly();

export const CardResponseSchema = InitiationSchema.extend({ url: NullableStringSchema })
  .transform((value) => ({ ...value, accepted: value.code.isSuccessful() }))
  .readonly();

export const PayoutResponseSchema = InitiationSchema.transform((value) => ({
  ...value,
  accepted: value.code.isSuccessful(),
})).readonly();

export const CallbackResponseSchema = z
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
  .transform((value) => ({
    code: value.code,
    successful: value.code.isSuccessful(),
    message: value.message,
    orderNumber: value.orderNumber,
    reference: value.reference,
    providerReference: value.provider_reference,
    amount: value.amount,
    amountCustomer: value.amountCustomer,
    phone: value.phone,
    currency: value.currency,
    createdAt: value.createdAt,
    channel: value.channel,
  }))
  .readonly();

export const TransactionSchema = z
  .object({
    amount: AmountSchema,
    amountCustomer: AmountSchema,
    channel: NullableStringSchema,
    createdAt: z.string(),
    currency: CurrencySchema,
    orderNumber: NullableStringSchema,
    reference: z.string(),
    status: StatusSchema,
  })
  .readonly();

export const CheckResponseSchema = z
  .object({
    code: StatusSchema,
    message: z.string().optional().default(""),
    transaction: TransactionSchema.nullable().optional().default(null),
  })
  .transform((value) => ({
    ...value,
    successful: value.code.isSuccessful() && value.transaction?.status.isSuccessful() === true,
  }))
  .readonly();

export type MobileResponse = z.infer<typeof MobileResponseSchema>;

export type CardResponse = z.infer<typeof CardResponseSchema>;

export type PayoutResponse = z.infer<typeof PayoutResponseSchema>;

export type CallbackResponse = z.infer<typeof CallbackResponseSchema>;

export type Transaction = z.infer<typeof TransactionSchema>;

export type CheckResponse = z.infer<typeof CheckResponseSchema>;

/** Parses a provider callback; it does not authenticate its sender. */
export function parseCallback(data: unknown): CallbackResponse {
  return CallbackResponseSchema.parse(data);
}
