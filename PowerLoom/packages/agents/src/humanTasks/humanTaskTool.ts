import { MAX_REASON_CHARS, QUERY_SOURCES, sourceLabel, type HumanTaskStep } from "@powerloom/core";
import { z } from "zod";

const SOURCES = ["app-insights", "log-analytics", "cosmos", "sql", "portal", "ado", "other"] as const;

export const reasonInput = (what: string) => z.string().min(1).max(MAX_REASON_CHARS, `reason is longer than ${MAX_REASON_CHARS} characters: shorten it to 1-2 sentences (what its answer changes); background goes in the hand-off package`).describe(`${what}; at most 2 short sentences`);

export const stepInput = z.object({
  action: z.string().min(1).describe("What to do, as an instruction"),
  source: z.enum(SOURCES).describe("Where it is done"),
  resource: z.string().min(1).describe("The exact resource and environment, e.g. 'App Insights orders-api (stage)'"),
  query: z.object({
    language: z.enum(["kql", "cosmos-sql", "sql"]),
    text: z.string().min(1).describe("Runs as written: real names and ids, no placeholders"),
  }).nullable().default(null).describe(`Required for ${QUERY_SOURCES.join(", ")} steps`),
  timeRange: z.string().nullable().default(null).describe("e.g. 'last 30 days'; also inside the query"),
  reportBack: z.string().min(1).describe("What the person pastes back"),
});

// A step that reads logs or data must bring the query a person runs as written.
export function missingQueryProblem(steps: HumanTaskStep[]): string | null {
  const missing = steps.map((step, index) => ({ step, index })).filter(({ step }) => QUERY_SOURCES.includes(step.source) && !step.query);

  if (missing.length === 0) {
    return null;
  }

  return `step(s) ${missing.map(({ step, index }) => `${index + 1} (${sourceLabel(step.source)})`).join(", ")} read logs or data; give each the query to run.`;
}
