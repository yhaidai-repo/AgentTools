import type { ResolveAction } from "./ResolveAction";

/** The Coordinator's answer to one open item of its execution, as PowerLoom takes it (CoordinatorResolveRequest). */
export interface ResolveItemInput {
  itemId: string;
  action: ResolveAction;
  why: string;
  answer?: string | null;
  answers?: Record<string, unknown> | null;
}
