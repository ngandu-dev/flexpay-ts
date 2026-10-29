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

export type MobileRequest = z.infer<typeof MobileRequestSchema>;

export type CardRequest = z.infer<typeof CardRequestSchema>;

export type PayoutRequest = z.infer<typeof PayoutRequestSchema>;

export function mobilePayload(request: MobileRequest, merchant: string) {
  return {
    merchant,
    type: "1",
    amount: request.amount,
    currency: request.currency,
    phone: request.phone,
    reference: request.reference,
    callback_url: request.callbackUrl,
  };
}

export function cardPayload(request: CardRequest, merchant: string) {
  return {
    merchant,
    type: "2",
    amount: request.amount,
    currency: request.currency,
    reference: request.reference,
    callback_url: request.callbackUrl,
    approve_url: request.approveUrl,
    cancel_url: request.cancelUrl,
    decline_url: request.declineUrl,
  };
}

export function payoutPayload(request: PayoutRequest, merchant: string) {
  return {
    merchant,
    type: 1,
    amount: request.amount,
    currency: request.currency,
    phone: request.phone,
    reference: request.reference,
    callbackUrl: request.callbackUrl,
  };
}
