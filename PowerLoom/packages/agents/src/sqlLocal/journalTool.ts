import { toMarkdownTable } from "@powerloom/sql";
import { z } from "zod";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { journalRows } from "./journalQuery";
import type { JournalRow } from "./models/JournalRow";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { actorOf } from "./activityGuard";
import { redactPasswords } from "./redactPasswords";
import { defineSqlLocalTool } from "./sqlLocalTool";

interface JournalInput {
  connection?: string;
  agent?: string;
  sinceHours?: number;
  limit?: number;
  mine?: boolean;
}

const DEFAULT_SINCE_HOURS = 24;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_REQUEST_CHARS = 200;

const input = {
  connection: z.string().trim().min(1).optional().describe("Only this Local SQL connection (a server's name, e.g. dev)"),
  agent: z.string().trim().min(1).optional().describe("Only this agent's calls, e.g. data-fixer"),
  sinceHours: z.number().int().min(1).max(24 * 365).optional().describe(`How far back to look, in hours. Default ${DEFAULT_SINCE_HOURS}.`),
  limit: z.number().int().min(1).max(MAX_LIMIT).optional().describe(`At most this many calls, newest first. Default ${DEFAULT_LIMIT}, at most ${MAX_LIMIT}.`),
  mine: z.boolean().optional().describe("true = only your own calls (your agent and run), e.g. to see what you did before"),
};

export function journalTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_journal",
    description: "What agents did to the local SQL Servers: the calls of sql_execute and the sql_local_* tools of this vault from the data access log, newest first, as a table of time, agent, run, tool, outcome, rows and the start of the request (claims and releases included). Filter by connection, agent, your own calls only and how far back; passwords are never shown.",
    input,
    readOnly: true,
    request: (value) => journalRequest(value),
    handler: (value, environment) => journal(environment, value),
  });
}

function journalRequest(value: JournalInput): string {
  const filters = [value.connection && `connection ${value.connection}`, value.agent && `agent ${value.agent}`, value.mine && "own calls", `last ${value.sinceHours ?? DEFAULT_SINCE_HOURS} h`];

  return `journal: ${filters.filter((filter) => filter).join(", ")}`;
}

async function journal(env: SqlLocalEnvironment, value: JournalInput): Promise<OutsideToolResult> {
  const sinceHours = value.sinceHours ?? DEFAULT_SINCE_HOURS;
  const rows = await journalRows(env.deps.db, { vault: env.context.vault, connection: value.connection, agent: value.agent, sinceHours, limit: value.limit ?? DEFAULT_LIMIT, actor: value.mine ? actorOf(env) : undefined });

  if (rows.length === 0) {
    return { text: `No sql_execute or sql_local_* call matches in the last ${sinceHours} hours.`, rows: 0 };
  }

  return { text: toMarkdownTable(["time", "agent", "run", "tool", "outcome", "rows", "request"], rows.map((row) => cellsOf(row))), rows: rows.length };
}

function cellsOf(row: JournalRow): unknown[] {
  return [timeText(row.startedAt), row.agentId, row.runId ?? "-", row.tool, row.outcome, row.rows, requestText(row.request)];
}

function timeText(time: Date): string {
  return `${time.toISOString().slice(0, 19).replace("T", " ")}Z`;
}

function requestText(request: string): string {
  return redactPasswords(request).replace(/\s+/g, " ").trim().slice(0, MAX_REQUEST_CHARS);
}
