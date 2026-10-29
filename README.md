# FlexPay TypeScript

TypeScript client for FlexPay corporate mobile-money and card collections, transaction checks,
callback parsing, and the existing payout API.

For credentials and the original provider documentation, contact [FlexPay](https://flexpay.cd).
This package requires Node.js 24 or newer and ships ESM, CommonJS, and TypeScript declarations.

## Installation

```sh
npm install @ngandu-dev/flexpay
```

These examples target unreleased version 3.0.0. The install command currently installs version 2;
use a local build of this checkout to review the version 3 API. The major Changeset remains unapplied.
For version 2 migration steps, see [UPGRADE_3.0.0.md](UPGRADE_3.0.0.md).

## Configure a client

Every client requires a `Credential` and a `BaseUrl` with exactly three versioned prefixes:
`payment`, `check`, and `payout`. There is no environment switch or implicit production fallback.

```ts
import { Client, productionBaseUrl } from "@ngandu-dev/flexpay";

const client = new Client(
  { merchant: "MERCHANT_CODE", token: "YOUR_TOKEN" },
  productionBaseUrl,
);
```

`productionBaseUrl` is a frozen value containing:

| Property | Prefix | Operations |
| --- | --- | --- |
| `payment` | `https://corporateapi.flexpay.cd/api/rest/v1` | `/paymentService` for mobile and card |
| `check` | `https://apicheck.flexpaie.com/api/rest/v1` | `/check/{orderNumber}` |
| `payout` | `https://backend.flexpay.cd/api/rest/v1` | `/merchantPayOutService` |

FlexPay has not supplied a corporate sandbox URL. Point every prefix at your local simulator
when testing. Include the version path but omit the service path.

```ts
import { Client, type BaseUrl } from "@ngandu-dev/flexpay";

const localBaseUrl = {
  payment: "http://localhost:8080/api/rest/v1",
  check: "http://localhost:8080/api/rest/v1",
  payout: "http://localhost:8080/api/rest/v1",
} satisfies BaseUrl;

const localClient = new Client(
  { merchant: "TESTMERCHANT", token: "test-token" },
  localBaseUrl,
);
```

`BaseUrlSchema` validates all three prefixes, removes surrounding whitespace and trailing slashes,
and freezes the result. Prefixes must be absolute HTTP(S) URLs without credentials, query strings,
fragments, or internal whitespace/control characters. Unknown configuration fields are rejected.
`CredentialSchema` rejects blank merchant codes and tokens without modifying their contents.
The client retains validated snapshots, so later caller mutations cannot change its configuration.

An optional third constructor argument accepts a Fetch-compatible function for testing or an
application-owned HTTP integration. It must honor the supplied abort signal and `redirect: "manual"`.

## Initiate payments

Use explicit methods. Both collections send JSON to the corporate payment endpoint with a bearer
header. Public input is camelCase; the client writes the documented snake_case wire fields.

```ts
const mobile = await client.mobile({
  amount: 10,
  currency: "USD",
  phone: "243810000001",
  reference: "mobile-order-123",
  callbackUrl: "https://example.com/payments/callback",
});

if (!mobile.accepted || !mobile.orderNumber) {
  throw new Error(mobile.message || "Payment initiation was not accepted");
}

const card = await client.card({
  amount: 10,
  currency: "USD",
  reference: "card-order-123",
  callbackUrl: "https://example.com/payments/callback",
  approveUrl: "https://example.com/payments/approved",
  cancelUrl: "https://example.com/payments/cancelled",
  declineUrl: "https://example.com/payments/declined",
});

if (!card.accepted || !card.orderNumber || !card.url) {
  throw new Error(card.message || "Card checkout is unavailable");
}

// Store card.orderNumber, then redirect the customer to card.url.
```

`accepted` reports request acceptance, not collection of funds. Wait for the transaction outcome
before fulfilling an order. Card checkout URLs and order numbers can be null or empty on rejection.

Inputs reject unknown fields. Amounts must be positive finite numbers, phone numbers must contain
exactly 12 digits, and references and callback/redirect strings must not be blank. References have
no client-imposed length cap.

`client.payout()` accepts `amount`, `currency`, `phone`, `reference`, and `callbackUrl`. Its response
has `accepted`. Payouts retain the existing provider protocol, including the `callbackUrl` wire field;
the corporate collection document does not replace that protocol.

## Read transaction outcomes

```ts
import { parseCallback } from "@ngandu-dev/flexpay";

const check = await client.check(mobile.orderNumber);

if (check.successful) {
  // The lookup succeeded and the nested transaction has a success status.
}

// incomingBody is the unknown JSON body received by your callback endpoint.
const callback = parseCallback(incomingBody);

if (callback.successful) {
  // The parsed callback claims success. Authenticate its sender in your application.
}
```

`parseCallback` requires no client or credentials. It validates the payload; it does not authenticate
the sender, establish webhook trust, or fulfill an order. `CallbackResponse` preserves amounts,
phone, currency, timestamps, channel, reference, order number, and `providerReference`. The wire
field is `provider_reference`; a pre-normalized `providerReference` input alias is not supported.

Every response `code` and transaction `status` is an immutable `Status` instance.
`status.value` preserves the numeric provider code. `status.isSuccessful()`
means code `0`, and `status.isFailure()` means code `1`. Other integer codes are retained without
assigning them a meaning. For example, a simulator status of `2` makes both methods return `false`.

Initiation results expose `accepted`; callback and check results expose `successful`. Check success
requires both a successful lookup code and a successful nested transaction status. A missing,
failed, pending, or unknown transaction cannot produce `successful: true`. Response objects,
nested transactions, and their `Status` objects are frozen so these derived outcomes cannot become stale.

Live checks have verified both the unknown-order rejection and an existing card order with lookup
code `0`, nested status `4`, and a message stating that the operator declined that order. The client
preserves status `4` and returns `successful: false`; this observation does not assign status `4` a
global meaning. The response omitted the nested order number, which normalizes to `null`. A paid
transaction with nested status `0` and the upstream pending-status code remain unverified.

## Failure behavior

Each HTTP attempt has a 30-second deadline. Payment and payout POST requests are sent once.
GET checks can retry three times after transient network, timeout, or server failures. Default delays
are 500, 1,000, and 2,000 milliseconds. On a 5xx response, a numeric `Retry-After` of at most two seconds
raises the delay when it exceeds the default. A longer, date-formatted, or invalid `Retry-After`
stops retries instead of retrying earlier than requested. The four attempts and three bounded waits
take at most 126 seconds, plus event-loop scheduling and processing time. No automatic retry follows
a 4xx response or malformed HTTP 200 response.

Redirects are not followed. A 3xx response raises `NetworkException` with `type: "unexpected_redirect"`.
This prevents the transport from forwarding a bearer token or replaying a POST to another location.
A timeout raises `NetworkException` with `type: "timeout"`.

Unreadable JSON and structurally invalid provider responses raise `NetworkException` with
`type: "invalid_response"`, HTTP status, and Content-Type. HTTP classifications are retained:
401/429 use `AccountException`, other 4xx use `ClientException`, and 5xx use `ServerException`.
HTTP failures containing JSON use `type: "http_error"`. Provider error bodies and raw fetch/parser
causes are not copied into these exceptions. Local request/configuration validation and
`parseCallback` report Zod validation errors.

A transport failure does not prove that a payment was rejected. Reconcile the original transaction
before attempting another collection.

## Design and tests

`Client` coordinates four provider operations. Configuration schemas own input validation and
immutable endpoint/credential snapshots. Request schemas and wire factories own request shape;
response schemas own normalization and distinguish acceptance from completion. `Status` owns the
meaning of a numeric provider code. `HttpTransport` owns bearer authentication, deadlines,
redirect policy, response validation failures, and bounded read retries.

For a card collection, the client validates input, creates the wire body, and asks the transport
for a response parsed by the card schema. That schema computes `accepted` from its `Status`.
For an HTML 403, the transport returns a `ClientException` marked `invalid_response`, sends no
second POST, and excludes the HTML from the diagnostic. The caller owns reconciliation.

```sh
bun install --frozen-lockfile
bun run format
bun run quality
bun run test:coverage
bun audit
```

`quality` runs formatting checks, type checks, tests, builds, and package/export validation.
Tests exercise injected Fetch implementations, exact wire payloads, immutable statuses,
acceptance/completion semantics, deadlines, redirects, and error classifications.

`src/__tests__/fixtures/corporate.json` contains deterministic simulator examples. Its pending code
`2` is a simulator convention, not a confirmed provider mapping. The provider rejection fixtures
record controlled observations from October 29, 2026. Mobile `callback_url` and `callbackUrl` probes
both advanced past missing-callback validation to an invalid-amount rejection. Card string probes
were inconclusive because absent callbacks also reached the amount error. Object-field controls
supported recognition of both spellings during input handling but did not verify initiation or
callback delivery. Serialization therefore keeps the documented `callback_url` field.
`provider-existing-order.json` preserves an observed declined-card check shape with an anonymized
order/reference and a synthetic timestamp in the observed format.
No automated test uses real credentials or submits a provider payment.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow and
[SECURITY.md](SECURITY.md) for private vulnerability reporting. Contributions follow the
[Code of Conduct](CODE_OF_CONDUCT.md). Released under the [MIT License](LICENSE).
