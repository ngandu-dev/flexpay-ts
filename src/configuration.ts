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
export type BaseUrl = z.infer<typeof BaseUrlSchema>;

export const productionBaseUrl: BaseUrl = Object.freeze({
  payment: "https://corporateapi.flexpay.cd/api/rest/v1",
  check: "https://apicheck.flexpaie.com/api/rest/v1",
  payout: "https://backend.flexpay.cd/api/rest/v1",
});

export const CredentialSchema = z
  .strictObject({
    merchant: z.string().refine((value) => value.trim() !== "", "Merchant cannot be empty"),
    token: z
      .string()
      .refine((value) => value.trim() !== "", "The authorization token cannot be empty"),
  })
  .readonly();

export type Credential = z.infer<typeof CredentialSchema>;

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
