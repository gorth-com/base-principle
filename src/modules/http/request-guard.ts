import type { Context, Env, MiddlewareHandler } from "hono";

export function createHonoRequestGuard<
  Auth,
  Binding extends Env = Env,
>(options: {
  verify: (request: Request) => Promise<Auth>;
  failure: (error: unknown, request: Request) => Response | Promise<Response>;
  assign: (context: Context<Binding>, identity: Auth) => void;
}): MiddlewareHandler<Binding> {
  return async (context, next) => {
    let identity: Auth;
    try {
      identity = await options.verify(context.req.raw);
    } catch (error) {
      return options.failure(error, context.req.raw);
    }
    options.assign(context, identity);
    await next();
  };
}
