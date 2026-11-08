import type { ToolAnnotations, ToolDefinition } from "@agenttools/runtime";
import type { z } from "zod";
import { fallbackHostOf } from "./instanceHost";
import type { OutsideResource } from "../models/OutsideResource";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import type { SqlLocalToolSpec } from "./models/SqlLocalToolSpec";

const LOCAL_SQL_OFF = "Local SQL is off for this vault: switch it on in Settings → Data access → Local SQL first.";

// A sql_local_* tool: every call is a data access log row (resource = the instance, the same name its Local SQL connection
// has, so the journal can filter by it), and none runs while the vault's Local SQL is off.
export function defineSqlLocalTool<TInput extends z.ZodRawShape>(env: SqlLocalEnvironment, spec: SqlLocalToolSpec<TInput>): ToolDefinition<any> {
  return defineOutsideTool(env.deps.outside, env.context, {
    name: spec.name,
    description: spec.description,
    input: spec.input,
    ...annotationsOf(spec),
    resource: (input) => resourceOf(env, spec.instance?.(input)),
    request: (input) => spec.request(input, env),
    handler: async (input) => (await env.options.readLocalSql()).enabled ? spec.handler(input, env) : localSqlOff(),
  });
}

function annotationsOf(spec: { destructive?: boolean; readOnly?: boolean }): { annotations?: ToolAnnotations } {
  if (spec.destructive) {
    return { annotations: { destructive: true } };
  }

  return spec.readOnly ? { annotations: { readOnly: true } } : {};
}

function resourceOf(env: SqlLocalEnvironment, instance?: string): OutsideResource {
  if (!instance) {
    return { kind: "sql", resource: "local-sql", target: env.access.url };
  }

  return { kind: "sql", resource: instance, target: fallbackHostOf(env.context.vault, instance) };
}

function localSqlOff(): OutsideToolResult {
  return { text: LOCAL_SQL_OFF, isError: true, refusal: LOCAL_SQL_OFF };
}
