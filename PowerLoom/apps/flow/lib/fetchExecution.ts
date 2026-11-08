import type { ExecutionView } from "./views";

/** One execution as its page draws it, fresh from /api/executions/<id>; null when it cannot be read. */
export async function fetchExecution(id: string): Promise<ExecutionView | null> {
  try {
    const response = await fetch(`/api/executions/${encodeURIComponent(id)}`, { cache: "no-store" });

    return response.ok ? ((await response.json()) as ExecutionView) : null;
  } catch {
    return null;
  }
}
