import { z } from "zod";

import { StatusSchema } from "../status";

export const AmountSchema = z.union([
  z.number().finite(),
  z.string().trim().min(1).transform(Number).pipe(z.number().finite()),
]);

export const NullableStringSchema = z.string().nullable().optional().default(null);

export const InitiationPayloadSchema = z.object({
  code: StatusSchema,
  message: z.string().optional().default(""),
  orderNumber: NullableStringSchema,
});
