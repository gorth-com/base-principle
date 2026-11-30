import {
  createNitroMiddleware,
  type NitroRequestEvent,
} from "../../configs/nitro";
import type { RequestRateLimitOptions } from "../rate-limit";

export interface ServiceHttpOptions {
  maxBodySize: number;
  compress?: boolean;
  cors?: boolean;
  rateLimitKey: RequestRateLimitOptions["key"];
  timeoutMs?: number | false;
  secureHeaders?: Record<string, string>;
  /** Inject an atomic store; tests may supply a deterministic fixture. */
  store?: RequestRateLimitOptions["store"];
}

export function createServiceHttp<Event extends NitroRequestEvent>(
  options: ServiceHttpOptions,
  store: RequestRateLimitOptions["store"],
  adapters: Pick<
    Parameters<typeof createNitroMiddleware<Event>>[0],
    "onError" | "toResponse" | "onSignal"
  >,
) {
  return createNitroMiddleware<Event>({
    maxBodySize: options.maxBodySize,
    compress: options.compress,
    timeoutMs: options.timeoutMs ?? 30_000,
    ...(options.secureHeaders ? { secureHeaders: options.secureHeaders } : {}),
    cors: options.cors
      ? {
          origins: "*",
          credentials: false,
          allowHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
          exposeHeaders: [
            "WWW-Authenticate",
            "X-Request-Id",
            "Server-Timing",
            "RateLimit-Limit",
            "RateLimit-Remaining",
            "RateLimit-Reset",
          ],
        }
      : undefined,
    rateLimit: {
      limit: 100,
      windowMs: 60_000,
      store: options.store ?? store,
      skip: (request) => {
        const { pathname } = new URL(request.url);
        return (
          (request.method === "GET" || request.method === "HEAD") &&
          (pathname === "/" || pathname === "/health")
        );
      },
      key: options.rateLimitKey,
    },
    ...adapters,
  });
}
