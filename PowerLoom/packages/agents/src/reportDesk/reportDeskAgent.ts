import type { AgentDefinition } from "@agenttools/config";
import { REPORT_DESK_INTEGRATION } from "./ReportDeskWriter";

// Takes the problem-report tasks of a flow's Report desk node (the mail it received, checked and stored by the backend). The report is
// outside text, so it gets the docs vault's reading tools and its two outputs only: no web, no repositories, no other agent. Off until
// the user turns it on; no schedule, a flow starts it.
export const REPORT_DESK_AGENT: Omit<AgentDefinition, "optionSpecs" | "integrationSpecs"> = {
  id: "report-desk",
  label: "Report desk",
  description: "Reads one problem report received by mail, looks in the vault for a record that already says it, and leaves a proposed record and a draft reply on the report for you to approve. Never writes to the vault and sends nothing.",
  enabled: false,
  schedule: null,
  model: { provider: "anthropic", model: "claude-sonnet-5" },
  limits: { maxTurns: 30, timeoutMinutes: 15 },
  budgets: { perRunUsd: 1, dailyUsd: 3 },
  capabilities: { webAccess: false, integrations: { [REPORT_DESK_INTEGRATION]: true } },
  skills: [],
  options: { batchSize: 3, maxFailures: 3 },
  canAssign: [],
  handles: ["problem-report"],
  waitFor: [],
};
