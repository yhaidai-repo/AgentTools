import type { ExecutionView } from "./views";

/** One execution as its page draws it, fresh from /api/executions/<id>, with the runs' result texts when asked; null when it cannot be read. */
export async function fetchExecution(id: string, { bodies = false }: { bodies?: boolean } = {}): Promise<ExecutionView | null> {
  try {
    const response = await fetch(`/api/executions/${encodeURIComponent(id)}${bodies ? "?bodies=1" : ""}`, { cache: "no-store" });

    return response.ok ? ((await response.json()) as ExecutionView) : null;
  } catch {
    return null;
  }
}
