import { ITEM_TEXT_LIMITS } from "./itemText/itemTextLimits";
import type { HumanTaskData } from "./models/HumanTaskData";
import type { HumanTaskStep } from "./models/HumanTaskStep";
import { stepTargetSummary } from "./stepTargets/stepTargetSummary";

// Steps that read logs or data must come with the query to run (user decision 2026-10-05).
export const QUERY_SOURCES: HumanTaskStep["source"][] = ["app-insights", "log-analytics", "cosmos", "sql"];
// The reason of a created task is the same short "why" a question carries: one limit, in ITEM_TEXT_LIMITS.
export const MAX_REASON_CHARS = ITEM_TEXT_LIMITS.why;

const SOURCE_LABELS: Record<HumanTaskStep["source"], string> = {
  "app-insights": "App Insights",
  "log-analytics": "Log Analytics",
  cosmos: "Cosmos DB",
  sql: "SQL",
  portal: "Azure portal",
  ado: "Azure DevOps",
  powerloom: "PowerLoom",
  other: "Other",
};

export function isHumanTaskData(data: unknown): data is HumanTaskData {
  return typeof data === "object" && data !== null && Array.isArray((data as HumanTaskData).steps);
}

export function sourceLabel(source: HumanTaskStep["source"]): string {
  return SOURCE_LABELS[source];
}

// The task's body as markdown: what agents read back in `<existing-items>` and the Vault item note shows.
export function renderHumanTaskBody(data: HumanTaskData): string {
  return [`**Why:** ${data.why}`, `**Solves:** ${data.solves}`, ...data.steps.map(renderStep)].join("\n\n");
}

function renderStep(step: HumanTaskStep, index: number): string {
  const where = `**Where:** ${sourceLabel(step.source)}: ${step.resource}${step.timeRange ? ` · **Time range:** ${step.timeRange}` : ""}`;
  const query = step.query ? [`\`\`\`${step.query.language}\n${step.query.text.trim()}\n\`\`\``] : [];

  const changes = step.target ? [`**Changes:** ${stepTargetSummary(step.target)}`] : [];

  return [`### Step ${index + 1}: ${step.action}`, where, ...changes, ...query, `**Report back:** ${step.reportBack}`].join("\n\n");
}
