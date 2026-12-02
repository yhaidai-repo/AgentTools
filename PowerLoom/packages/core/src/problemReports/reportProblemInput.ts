import { z } from "zod";
import { vaultInput } from "../actions/inputs";
import { DIAGNOSTIC_LIMITS, REPORT_LIMITS } from "./problemReportLimits";

const KINDS = ["bug", "agent-misbehaviour", "question", "idea"] as const;
const SEVERITIES = ["blocker", "major", "minor"] as const;
const FREQUENCIES = ["always", "sometimes", "once"] as const;
const COMPONENT = /^(web|api|agent-runner|mcp|sandbox|browser|install|other|agent:\S+)$/;
const CONTROL_CHARACTER = /\p{Cc}/u;

const line = (max: number) => z.string().trim().min(1).max(max).refine((value) => !CONTROL_CHARACTER.test(value), "one line, no line breaks or control characters");
const text = (max: number) => z.string().trim().min(1).max(max);
const numbers = (max: number) => z.array(z.number().int().positive()).max(max).default([]);

export const reportProblemInput = z.object({
  vault: vaultInput.max(REPORT_LIMITS.name),
  title: line(REPORT_LIMITS.title).describe("The problem in one line; it becomes part of the mail's subject"),
  kind: z.enum(KINDS).describe("bug, agent-misbehaviour (an agent did the wrong thing), question or idea"),
  component: line(REPORT_LIMITS.component).regex(COMPONENT, "web, api, agent-runner, mcp, sandbox, browser, install, agent:<id> or other").describe("Where it happened: web, api, agent-runner, mcp, sandbox, browser, install, agent:<id> (e.g. agent:refinement) or other"),
  severity: z.enum(SEVERITIES).describe("blocker, major or minor, as the user judges it"),
  whatIDid: text(REPORT_LIMITS.text).describe("What the user was doing"),
  expected: text(REPORT_LIMITS.text).describe("What should have happened"),
  actual: text(REPORT_LIMITS.text).describe("What happened instead"),
  steps: z.array(text(REPORT_LIMITS.step)).max(REPORT_LIMITS.steps).default([]).describe("The steps that reproduce it, in order"),
  frequency: z.enum(FREQUENCIES).describe("always, sometimes or once"),
  workaround: text(REPORT_LIMITS.workaround).optional().describe("How the user gets around it, when they do"),
  runIds: numbers(DIAGNOSTIC_LIMITS.runs).describe("The runs it is about, e.g. [2716] for RUN-2716: their trace, tool calls, logs, outcome and error go with the report"),
  failureReportIds: numbers(DIAGNOSTIC_LIMITS.failureReports).describe("Reported failures it is about, e.g. [12] for FR-12; the vault's last 24 hours of them when left out"),
  taskIds: z.array(line(DIAGNOSTIC_LIMITS.taskIdChars)).max(DIAGNOSTIC_LIMITS.tasks).default([]).describe("The tasks it is about, e.g. ['AT-38519-002']: their latest runs (with traces, tool calls and logs) and what was logged about them go with the report"),
  attachments: z.array(z.string().trim().min(1)).max(REPORT_LIMITS.files).default([]).describe("Files to attach, by their path on this PC (under the vaults folder or the repos folder): png, jpg, txt, log or json, at most 20 MB in all. They are sent as they are, nothing in them hidden"),
});
