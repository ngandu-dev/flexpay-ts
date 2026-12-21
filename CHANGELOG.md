# Changelog

## 4.0.2

### Patch Changes

- Update the locked development dependency graph to resolve security advisories in Vite and semver. Runtime dependencies are unchanged.

## 4.0.1

### Added

- Add `BaseUrl.sandbox(url)` to use one sandbox prefix for payments, checks, and payouts.
- Document production and sandbox configuration consistently with the PHP client.

## 4.0.0

### Breaking changes

- Replace plain configuration and operation inputs with immutable Credential, BaseUrl and request classes. Move acceptance and completion decisions to response methods, and replace parseCallback with CallbackResponse.fromPayload. Keep schema-inferred input types, composable response schemas, Status-only codes, typed async operations and the existing provider wire protocol. See UPGRADE_4.0.0.md for migration from versions 2 and 3.

  Align the PHP and TypeScript README structure and examples, using version 4 throughout. Remove the design, provider evidence and response errors sections from both READMEs.

## 3.0.0

### Breaking changes

- Replace the positional credential/environment constructor with `Client(Credential, BaseUrl, optionalFetch)`. `BaseUrl` requires exactly `payment`, `check`, and `payout` prefixes. Remove environment switches and endpoint aliases; expose frozen `productionBaseUrl` for explicit selection.
- Use the corporate endpoint and bearer header for mobile/card collection. Serialize documented snake_case fields, remove obsolete request properties and the legacy card reference cap, and reject unknown fields. Payout wire behavior is unchanged.
- Remove `pay()` dispatch and the generic client success helper. Initiation responses expose `accepted`; checks and callbacks expose `successful`. Move callback parsing to standalone `parseCallback` and reporting fields to `CallbackResponse`.
- Replace status enums and raw numeric response fields with immutable `Status` objects. Preserve unknown integer codes through `.value`; expose `isSuccessful()` for code 0 and `isFailure()` for code 1. Freeze normalized responses and nested transactions.
- JSON serialization retains the `Status` object shape, such as `{"value":0}`. Consumers that persist or forward numeric codes must map `.value` explicitly.
- Accept only canonical `provider_reference` callback input. Strict inputs reject whitespace-only values and non-digit phone numbers; order checks reject blank values and dot segments.
- Send POST requests once, retry only reads, honor numeric `Retry-After` delays up to two seconds, and stop retries for longer or ambiguous server waits. Abort each attempt after 30 seconds, close unfinished responses, and reject redirects without following them. A body timeout cannot bypass a known HTTP rejection or server wait. Normalize malformed JSON and response structures to transport errors without provider bodies or unsafe parser causes.

### Added

- Separate configuration, status, request, response, and transport responsibilities while keeping the public package interface explicit.
- Deterministic contract seeds, provider-observed rejection fixtures, and tests for endpoint isolation, exact wire fields, immutable outcomes, validation, deadlines, redirects, retries, and error handling.
- An anonymized existing-order check fixture verifies lookup code 0, nested status 4, numeric amount normalization, and an omitted nested order number. The observed message described that card order as declined; status 4 retains no global mapping. Paid status-0 and pending transactions remain unverified.
- Preserve the documented `callback_url` serialization after controlled alias probes. Those rejection-only observations support input recognition, not successful collection or callback delivery.
- Move migration instructions and before/after examples to [UPGRADE_3.0.0.md](UPGRADE_3.0.0.md), and include the guide in the npm package. Keep current API examples and the design walkthrough in the README. Include all source modules in coverage and keep generated reports out of formatting and version control.

### Security

- Update Zod to 4.6.7 and Vitest/coverage to 5.0.5, clearing the dependency audit findings.

## 2.0.5

### Patch Changes

- Update the locked dependency graph to patched development tools and require quality checks, tests, and a security audit to pass before publishing stable tags.

## 2.0.4

### Patch Changes

- Update the package repository metadata to ngandu-dev/flexpay-ts after the GitHub repository rename so publishing metadata matches the workflow repository.

## 2.0.3

### Patch Changes

- 64926c2: Update the locked development dependencies shell-quote to 1.11.0 and source-map-js to 1.2.2 to address GHSA-pqg4-j6r4-53mv and GHSA-68fv-2mgg-jv7q. Preserve the existing dependency ranges and runtime API.
- Run release automation on stable tag pushes, publish npm packages through trusted publishing, and create GitHub releases with generated notes. Leave prereleases to manual publishing.

## 2.0.2

### Patch Changes

- Add optional `apiBaseUrl` and `cardBaseUrl` prefixes to the Client constructor and Environment helper. Preserve existing sandbox/production defaults, normalize trailing slashes, validate HTTP(S) endpoints, and export the `BaseUrls` options type for local integration testing.

All notable changes to `@ngandu-dev/flexpay` are documented in this file. This project follows
[Semantic Versioning](https://semver.org/).

## 2.0.1

### Patch Changes

- Remove Commitlint and its transitive dependencies, configuration, and commit-message hook while preserving pre-commit validation. Refresh compatible dependencies and the Bun lockfile.

  Upgrade to Zod 4.5.4, Vitest 5, and TypeScript 6.0.3. Explicitly load Node.js types for the updated compiler; retain the TypeScript compiler API required by tsup declaration generation and accommodate its internally generated deprecated compiler option.

## 2.0.0

### Changed

- Renamed the package to `@ngandu-dev/flexpay`.
- Reject malformed status codes and non-finite transaction amounts instead of coercing them into
  valid response values.
- Preserve the request-to-response relationship in `Client.pay()` and expose safer callback and
  success-check types.
- Export public schemas, status, currency, and environment types from the package root.
- Add explicit ESM, CommonJS, and declaration export conditions and publish Zod as a runtime
  dependency.
- Update usage examples so card requests and transaction checks are valid TypeScript.

### Removed

- Removed support for the former package coordinate.

## 1.1.0

### Minor Changes

- removed pay overload

## 1.0.2

### Patch Changes

- fix audit issues

## 1.0.1

### Patch Changes

- fix: minify production dist
