---
"@ngandu-dev/flexpay": major
---

Move mobile/card collection to the corporate API with bearer-header authentication and documented wire fields. Require `Client(Credential, BaseUrl, optionalFetch)` with exactly `payment`, `check`, and `payout` prefixes; remove environments, endpoint aliases, and implicit destinations.

Keep explicit mobile/card/payout/check operations and move callback parsing to standalone `parseCallback`. Distinguish initiation `accepted` from check/callback `successful`. Replace status enums and numeric unions with immutable `Status` values and freeze normalized results. Remove obsolete request fields, shape-based dispatch, and normalized callback input aliases.

Separate transport and protocol responsibilities. Retry only GET checks, honor short numeric Retry-After delays and stop for longer or ambiguous waits, bound each attempt to 30 seconds, refuse redirects, and normalize invalid JSON and response shapes without exposing provider bodies. Add deterministic seeds, observed rejection regressions, an anonymized declined-card lookup, and migration/design documentation. A real existing-order lookup with code 0 and nested status 4 parsed correctly; paid status-0 and pending-status examples remain unconfirmed.

Update Zod to 4.6.7 and Vitest/coverage to 5.0.5 to clear dependency audit findings. See UPGRADE_3.0.0.md for migration steps and before/after examples. The upgrade guide is included in the npm package; the README documents current usage.
