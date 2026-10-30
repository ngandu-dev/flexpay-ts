# Upgrade to FlexPay TypeScript 4.0.0

Version 4 replaces plain configuration and request objects with immutable classes. Response objects
own their acceptance and completion methods. This guide covers migration from version 3, with the
additional changes for version 2 at the end. Current examples are in the [README](README.md).

Node.js 24 or newer is required. ESM, CommonJS, TypeScript declarations, Zod schemas, and async/await
remain supported. PHP and TypeScript now share version 4 and the same operation vocabulary.

## Construct configuration objects

Replace plain credentials and `productionBaseUrl` with `Credential` and `BaseUrl.production()`.
The client still requires an explicit destination. Production defaults in an application's Symfony
configuration do not make the SDK destination optional.

Before, version 3:

```ts
import { Client, productionBaseUrl } from "@ngandu-dev/flexpay";

const client = new Client(
  { merchant: "MERCHANT_CODE", token: "YOUR_TOKEN" },
  productionBaseUrl,
);
```

After, version 4:

```ts
import { BaseUrl, Client, Credential } from "@ngandu-dev/flexpay";

const credential = new Credential({ merchant: "MERCHANT_CODE", token: "YOUR_TOKEN" });
const client = new Client(credential, BaseUrl.production());
```

For a simulator, supply all three prefixes in a `BaseUrl` instance:

```ts
const localClient = new Client(
  new Credential({ merchant: "TESTMERCHANT", token: "test-token" }),
  new BaseUrl({
    payment: "http://localhost:8080/api/rest/v1",
    check: "http://localhost:8080/api/rest/v1",
    payout: "http://localhost:8080/api/rest/v1",
  }),
);
```

The production prefixes remain:

| Property | Prefix |
| --- | --- |
| `payment` | `https://corporateapi.flexpay.cd/api/rest/v1` |
| `check` | `https://apicheck.flexpaie.com/api/rest/v1` |
| `payout` | `https://backend.flexpay.cd/api/rest/v1` |

Prefixes include the API version and omit the operation path. They must be absolute HTTP(S) URLs
without credentials, queries, fragments, backslashes, or internal whitespace/control characters.
Surrounding whitespace and trailing slashes are removed. Credentials must be nonblank; their
contents are preserved. Unknown configuration fields are rejected.

Configuration validates synchronously at object construction. Missing or invalid instances passed
by a JavaScript caller cause a `TypeError` before HTTP. The optional third client argument remains
a Fetch-compatible function that must honor the supplied abort signal and `redirect: "manual"`.

## Construct operation requests

Replace each plain request with its matching class. Constructors take a named options object, so
TypeScript retains readable field names without positional argument lists.

Before, version 3:

```ts
const mobile = await client.mobile({
  amount: 10,
  currency: "USD",
  phone: "243999999999",
  reference: "invoice-123",
  callbackUrl: "https://merchant.example/callback",
});
```

After, version 4:

```ts
import { MobileRequest } from "@ngandu-dev/flexpay";

const mobile = await client.mobile(new MobileRequest({
  amount: 10,
  currency: "USD",
  phone: "243999999999",
  reference: "invoice-123",
  callbackUrl: "https://merchant.example/callback",
}));
```

Card and payout use the same pattern:

```ts
import { CardRequest, PayoutRequest } from "@ngandu-dev/flexpay";

const card = await client.card(new CardRequest({
  amount: 10,
  currency: "USD",
  reference: "invoice-124",
  callbackUrl: "https://merchant.example/callback",
  approveUrl: "https://merchant.example/approved",
  cancelUrl: "https://merchant.example/cancelled",
  declineUrl: "https://merchant.example/declined",
}));

const payout = await client.payout(new PayoutRequest({
  amount: 10,
  currency: "USD",
  phone: "243999999999",
  reference: "payout-123",
  callbackUrl: "https://merchant.example/payout-callback",
}));
```

`MobileRequest` and `PayoutRequest` are distinct even though their inputs have the same fields.
Passing the wrong operation's object is a type error and is also rejected at runtime.

Request validation now happens synchronously in the constructor. Put construction inside the
same `try` block as the awaited operation if both failures should share application handling:

```ts
try {
  const request = new MobileRequest(input);
  const response = await client.mobile(request);
  // Handle response.isAccepted() and the optional order number.
} catch (error: unknown) {
  // Distinguish local Zod validation errors from NetworkException HTTP failures.
}
```

Amounts must be positive finite numbers. Phones require exactly 12 digits. References, callbacks,
and return strings must contain non-whitespace content; URL reachability is not checked. Unknown
request fields are rejected. Changing the original input cannot mutate an existing request.
`toPayload()` returns a fresh provider-shaped body without credentials. The transport adds the
client's merchant and bearer token, so a request can be reused across clients without retaining either.

## Use inferred input types for forms and drafts

`BaseUrl`, `Credential`, `MobileRequest`, `CardRequest`, and `PayoutRequest` now name classes. Use
their corresponding `*Input` types for plain input data. These types are inferred from Zod schemas.

```ts
import { MobileRequest, type MobileRequestInput } from "@ngandu-dev/flexpay";

const input = {
  amount: 10,
  currency: "USD",
  phone: "243999999999",
  reference: "invoice-123",
  callbackUrl: "https://merchant.example/callback",
} satisfies MobileRequestInput;

const request = new MobileRequest(input);
```

The configuration and request schemas still validate plain input. For example,
`MobileRequestSchema.parse(unknownInput)` returns validated input; wrap it in `new MobileRequest(...)`
when calling the client. Class properties are readable but immutable. Keep plain drafts for editing,
spreading, or serializing configuration and requests; their class instances store data privately.

## Replace response flags with methods

| Version 3 | Version 4 | Meaning |
| --- | --- | --- |
| `mobile.accepted`, `card.accepted`, `payout.accepted` | `response.isAccepted()` | Initiation code is zero. |
| `check.successful` | `check.isSuccessful()` | Lookup code and nested transaction status are both zero. |
| `callback.successful` | `callback.isSuccessful()` | The callback claims code zero. |
| `transaction.status.isSuccessful()` | `transaction.isSuccessful()` | Transaction status is zero. |

No boolean aliases are retained. An accepted initiation does not guarantee an order number or
checkout URL, and it does not confirm collection of funds.

```ts
if (!card.isAccepted() || !card.orderNumber || !card.url) {
  throw new Error(card.message || "Card checkout is unavailable");
}

const check = await client.check(card.orderNumber);

if (check.isSuccessful()) {
  // Reconcile the paid order in your application.
}
```

Response and transaction objects are immutable class instances. `code` and `status` remain `Status`
objects, never `Status | number`. Read `.value` for the numeric code. `isSuccessful()` recognizes
zero and `isFailure()` recognizes one; unknown integers retain their values without an inferred
pending or terminal meaning. A false completion predicate alone does not prove failure.

## Parse callbacks through their response class

Replace `parseCallback(payload)` with `CallbackResponse.fromPayload(payload)`. It accepts `unknown`
and needs no client or credentials.

```ts
import { CallbackResponse } from "@ngandu-dev/flexpay";

const callback = CallbackResponse.fromPayload(incomingBody);
const claimedSuccess = callback.isSuccessful();
const providerReference = callback.providerReference;
```

Only the wire field `provider_reference` populates `providerReference`. Parsing does not authenticate
the sender or authorize fulfillment. Keep those checks in your application.

Every response class and `Transaction` has `fromPayload(unknown)` and a composable `.schema`.
The existing named response schema exports now produce class instances:

```ts
import { z } from "zod";
import { CheckResponseSchema, type CheckResponse } from "@ngandu-dev/flexpay";

const responses: CheckResponse[] = z.array(CheckResponseSchema).parse(incomingChecks);
const successful = responses.filter((response) => response.isSuccessful());
```

## Update response serialization

The `accepted` and `successful` flags are no longer serialized. Response data remains enumerable,
with nested `Status` values serialized as `{ "value": 0 }`. JSON does not preserve class methods.
Map values explicitly when your stored contract needs numeric provider codes or outcome flags:

```ts
const storedCheck = {
  code: check.code.value,
  message: check.message,
  transaction: check.transaction === null
    ? null
    : { ...check.transaction, status: check.transaction.status.value },
};

const storedJson = JSON.stringify(storedCheck);
```

The numeric representation can be parsed back into objects:

```ts
import { CheckResponse } from "@ngandu-dev/flexpay";

const restored = CheckResponse.fromPayload(JSON.parse(storedJson));
const successful = restored.isSuccessful();
```

## Retain transport and reconciliation behavior

The corporate wire protocol is unchanged from version 3. Collections use `callback_url`; card
return fields use snake_case. Payout keeps numeric `type: 1` and `callbackUrl`. Tokens appear only
in the bearer header.

All POST operations are attempted once. GET checks retry transient failures at most three times
after the initial attempt. Each attempt has a 30-second deadline. Backoff remains 500, 1000, and
2000 milliseconds; valid integer-seconds `Retry-After` values up to two seconds can extend it.
Longer delays, HTTP dates, and malformed values stop retries. HTTP 4xx and malformed HTTP 2xx
responses are not retried. Redirects are not followed.

`NetworkException` retains `network_error`, `timeout`, `unexpected_redirect`, `http_error`, and
`invalid_response` classifications. HTTP 401/429 use `AccountException`, other 4xx use
`ClientException`, and 5xx use `ServerException`. Invalid-response diagnostics include status and
Content-Type. Raw bodies and original fetch/parser errors are excluded from causes.

Local construction and callback validation report Zod errors. A transport failure does not establish
whether a payment was accepted. Reconcile the original transaction before retrying a collection.

## Additional changes from version 2

Apply these changes as well as the object migration above:

- Replace positional merchant/token arguments, `Environment`, `EnvironmentType`, `BaseUrls`,
  `apiBaseUrl`, and `cardBaseUrl` with `Credential` and a three-prefix `BaseUrl`.
- Replace `pay()` with `mobile()` or `card()`. Remove request `description`, mobile return URLs,
  card `homeUrl`, and application assumptions about the old `/pay` endpoint or body authorization.
- Replace `client.isSuccessful()` with the operation response's method. A status check now requires
  both top-level lookup success and nested transaction success.
- Replace `client.handleCallback()` with `CallbackResponse.fromPayload()`.
- Replace `Status.SUCCESS`, `Status.FAILURE`, and numeric comparisons with `Status` predicates or
  `.value`. `StatusSchema` parses provider integers and canonical integer strings, not normalized objects.
- Keep reporting amounts, phone, currency, timestamps, channel, reference, and provider reference on
  callbacks and transactions. Initiation responses expose code, message, and nullable order number;
  card initiation also exposes a nullable URL.

FlexPay has not supplied a corporate sandbox URL. Point all three prefixes at your simulator for
tests. Simulator pending code `2` is not a provider guarantee. Observed corporate responses include
rejections and a card check with lookup code `0`, status `4`, and an operator-declined message.
That observation does not establish a universal meaning for `4`. Successful-payment status zero
and the provider's pending-code mapping remain unverified. Automated tests use fixtures and injected
HTTP implementations without submitting payments.
