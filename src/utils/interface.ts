import type { Context } from "hono";

export interface Binding<Variables extends object> {
  Variables: Variables;
}

export type Event<Variables extends object> = Context<Binding<Variables>>;
