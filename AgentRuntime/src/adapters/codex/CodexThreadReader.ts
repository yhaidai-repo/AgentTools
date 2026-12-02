import type { CodexThreadEnd } from "./models/CodexThreadEnd";
import type { CodexThreadReport } from "./models/CodexThreadReport";
import type { CodexTokenTotals } from "./models/CodexTokenTotals";
import { objectOf } from "./codexWindows";
import { tokenTotalsOf } from "./settledUsage";

// The response items that are the model calling a tool (built-in, MCP or custom).
const TOOL_CALL_ITEMS = ["function_call", "custom_tool_call", "local_shell_call", "web_search_call"];

// Reads a spawned thread's rollout entry by entry into what it tells of the sub-agent. Field names as Codex 0.164 writes
// them; the first line's spawn source as read from a real sub-agent's rollout (2026-11-11).
export class CodexThreadReader {
  private name: string | null = null;
  private prompt: string | null = null;
  private model: string | null = null;
  private totals: CodexTokenTotals | null = null;
  private toolUses = 0;
  private startedAt: Date | null = null;
  private end: CodexThreadEnd | null = null;

  add(entry: Record<string, unknown>): void {
    const payload = objectOf(entry.payload);

    this.startedAt ??= dateOf(entry.timestamp);

    switch (entry.type) {
      case "session_meta":
        this.name ??= nameOf(payload);
        return;
      case "turn_context":
        this.model = typeof payload.model === "string" && payload.model ? payload.model : this.model;
        return;
      case "response_item":
        this.toolUses += TOOL_CALL_ITEMS.includes(String(payload.type)) ? 1 : 0;
        return;
      case "event_msg":
        this.addEvent(entry, payload);
        return;
    }
  }

  result(): CodexThreadReport {
    return { name: this.name, prompt: this.prompt, model: this.model, totals: this.totals, toolUses: this.toolUses, startedAt: this.startedAt, end: this.end };
  }

  private addEvent(entry: Record<string, unknown>, payload: Record<string, unknown>): void {
    switch (payload.type) {
      case "user_message":
        this.prompt ??= typeof payload.message === "string" && payload.message.trim() ? payload.message : null;
        return;
      case "token_count":
        this.totals = tokenTotalsOf(entry) ?? this.totals;
        return;
      case "task_started":
        this.end = null;
        return;
      case "task_complete":
        this.end = { status: "completed", summary: typeof payload.last_agent_message === "string" ? payload.last_agent_message : null, at: dateOf(entry.timestamp) };
        return;
      case "turn_aborted":
        this.end = { status: "stopped", summary: null, at: dateOf(entry.timestamp) };
        return;
    }
  }
}

function nameOf(payload: Record<string, unknown>): string | null {
  const spawn = objectOf(objectOf(objectOf(payload.source).subagent).thread_spawn);
  const path = typeof spawn.agent_path === "string" ? spawn.agent_path.split("/").filter(Boolean).at(-1) : undefined;
  const name = [spawn.agent_role, spawn.agent_nickname, payload.agent_nickname, path].find((value) => typeof value === "string" && value !== "");

  return typeof name === "string" ? name : null;
}

function dateOf(value: unknown): Date | null {
  const date = typeof value === "string" ? new Date(value) : null;

  return date && Number.isFinite(date.getTime()) ? date : null;
}
