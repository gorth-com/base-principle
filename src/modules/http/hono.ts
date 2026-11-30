import { TrieRouter } from "hono/router/trie-router";
import type { Env, Hono, MiddlewareHandler } from "hono";

export class RequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function readBody(request: Request, maximum: number) {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maximum) throw new RequestError(413, "The file is too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, "A request body is required.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new RequestError(413, "The file is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}
export async function readJson(request: Request, maximum: number) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new RequestError(415, "Use application/json.");
  const bytes = await readBody(request, maximum);
  try {
    return JSON.parse(bytes.toString("utf8")) as unknown;
  } catch {
    throw new RequestError(400, "Invalid JSON document.");
  }
}

// ECONNRESET alone can also mean an upstream failure. Only the incoming
// request's own abort reason is an expected client disconnect.
export async function handleClientDisconnect(
  request: Request,
  next: () => Response | Promise<Response>,
): Promise<Response> {
  try {
    return await next();
  } catch (error) {
    if (request.signal.aborted && error === request.signal.reason)
      return new Response(null, {
        status: 499,
        headers: { "Cache-Control": "no-store" },
      });
    throw error;
  }
}

export function httpMethods<E extends Env>(
  router: Hono<E>,
): MiddlewareHandler<E> {
  // Lazily index the mounted routes, after all the routers are registered.
  let methods: TrieRouter<string> | undefined;
  return async (context, next) => {
    if (!methods) {
      methods = new TrieRouter<string>();
      for (const route of router.routes) {
        if (route.method !== "ALL")
          methods.add("ALL", route.path, route.method);
      }
    }
    const matching = methods.match("GET", context.req.path)[0];
    if (matching.length) {
      const allowed = new Set(matching.map(([method]) => method));
      if (allowed.has("GET")) allowed.add("HEAD");
      allowed.add("OPTIONS");
      const { method } = context.req.raw;
      if (method === "OPTIONS" || !allowed.has(method)) {
        return new Response(null, {
          status: method === "OPTIONS" ? 204 : 405,
          headers: { Allow: [...allowed].sort().join(", ") },
        });
      }
    }
    await next();
  };
}

export function httpResponseHeaders(
  responseHeaders: Headers,
  {
    auth,
    privatePage,
    privateApi,
  }: {
    auth: boolean;
    privatePage: boolean;
    privateApi: boolean;
  },
) {
  const headers = new Headers();
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", auth ? "no-referrer" : "same-origin");
  if (
    auth ||
    privatePage ||
    (privateApi && !responseHeaders.has("Cache-Control"))
  ) {
    headers.set("Cache-Control", "no-store");
  }
  if (privatePage) headers.set("X-Robots-Tag", "noindex, nofollow");
  return headers;
}
