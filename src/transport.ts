import type { z } from "zod";

import type { Credential } from "./configuration";
import { NetworkException } from "./exception";

type AttemptResult<T> =
  | { kind: "response"; response: T }
  | { kind: "failure"; error: NetworkException; minimumRetryDelay: number | null };

/** Owns authenticated HTTP requests, response validation, and bounded read retries. */
export class HttpTransport {
  constructor(
    private readonly credential: Credential,
    private readonly fetch: typeof globalThis.fetch,
  ) {}

  async request<S extends z.ZodType>(
    method: "GET" | "POST",
    url: string,
    schema: S,
    body?: Record<string, unknown>,
  ): Promise<z.output<S>> {
    const retries = method === "GET" ? 3 : 0;

    for (let attempt = 0; ; attempt++) {
      const result = await this.attempt(method, url, schema, body);

      if (result.kind === "response") {
        return result.response;
      }

      if (attempt >= retries || !canRetry(result.error) || result.minimumRetryDelay === null) {
        throw result.error;
      }

      const delay = Math.max(500 * 2 ** attempt, result.minimumRetryDelay);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  private async attempt<S extends z.ZodType>(
    method: "GET" | "POST",
    url: string,
    schema: S,
    body?: Record<string, unknown>,
  ): Promise<AttemptResult<z.output<S>>> {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 30_000);
    let minimumRetryDelay: number | null = 0;

    try {
      const response = await this.fetch(url, {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${this.credential.token}`,
          "Content-Type": "application/json",
        },
        body:
          method === "POST"
            ? JSON.stringify({ merchant: this.credential.merchant, ...body })
            : undefined,
      });

      if (response.status >= 500 && response.status <= 599) {
        minimumRetryDelay = parseRetryAfter(response.headers.get("retry-after"));
      } else if (response.status >= 300 && response.status < 500) {
        minimumRetryDelay = null;
      }

      if (response.status >= 300 && response.status < 400) {
        throw NetworkException.create(
          "FlexPay returned an unexpected redirect",
          "unexpected_redirect",
          response.status,
        );
      }

      const contentType = response.headers.get("content-type") ?? "unknown";
      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        throw invalidResponse(response.status, contentType);
      }

      if (!response.ok) {
        throw NetworkException.create(
          "FlexPay rejected the HTTP request",
          "http_error",
          response.status,
        );
      }

      const result = schema.safeParse(payload);

      if (!result.success) {
        throw invalidResponse(response.status, contentType);
      }

      return { kind: "response", response: result.data };
    } catch (error: unknown) {
      const failure = controller.signal.aborted
        ? new NetworkException("FlexPay request exceeded the 30-second deadline", "timeout")
        : error instanceof NetworkException
          ? error
          : new NetworkException("FlexPay request failed", "network_error");

      return { kind: "failure", error: failure, minimumRetryDelay };
    } finally {
      clearTimeout(deadline);
      controller.abort();
    }
  }
}

function invalidResponse(status: number, contentType: string): NetworkException {
  return NetworkException.create(
    `FlexPay returned an invalid response (Content-Type: ${contentType})`,
    "invalid_response",
    status,
  );
}

function canRetry(error: NetworkException): boolean {
  return error.status === undefined || (error.status >= 500 && error.status <= 599);
}

function parseRetryAfter(value: string | null): number | null {
  if (value === null) {
    return 0;
  }

  if (!/^\d+$/.test(value)) {
    return null;
  }

  const seconds = Number(value);

  return seconds <= 2 ? seconds * 1_000 : null;
}
