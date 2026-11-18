import { z } from "zod";
import type { InspectionReport } from "./models/InspectionReport";

export const INSPECTION_REPORT_KIND = "inspection-report";
export const INSPECTION_VERDICTS = ["Looks safe", "Suspicious", "Dangerous", "Can't tell"] as const;
export const MAX_CONTENT_ENTRIES = 50;
export const MAX_EVIDENCE_LINES = 5;
export const MAX_EVIDENCE_CHARS = 200;
export const MAX_SUMMARY_CHARS = 160;

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const count = z.number().int().min(0).max(1_000_000);

// One line of plain text: file names and evidence come out of the inspected file, so a line break or control character is refused.
const line = (max: number) => z.string().min(1).max(max).refine((text) => !CONTROL_CHARACTERS.test(text), "one line of text, no line breaks or control characters");

const entry = z.object({ name: line(200), size: z.number().int().min(0), type: line(60) }).strict();
const counts = z.object({ files: count, executables: count, scripts: count, macros: count, encrypted: count }).strict();

export const inspectionReportSchema = z
  .object({
    kind: z.literal(INSPECTION_REPORT_KIND),
    file: z.object({ name: line(255), sha256: z.string().regex(/^[0-9a-f]{64}$/, "the 64 lowercase hex characters sha256sum printed") }).strict(),
    type: line(120),
    contents: z.array(entry).max(MAX_CONTENT_ENTRIES),
    verdict: z.enum(INSPECTION_VERDICTS),
    counts,
    evidence: z.array(line(MAX_EVIDENCE_CHARS)).max(MAX_EVIDENCE_LINES),
    summary: line(MAX_SUMMARY_CHARS),
  })
  .strict();

/** Why `data` is not the report form, one line per problem (empty when it fits). */
export function inspectionReportProblems(data: unknown): string[] {
  const parsed = inspectionReportSchema.safeParse(data);

  return parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join(".") || "data"}: ${issue.message}`);
}

export function readInspectionReport(data: unknown): InspectionReport {
  return inspectionReportSchema.parse(data);
}

/** True for the data an Inspector's write_result recorded, whatever else it holds. */
export function isInspectionReport(data: unknown): boolean {
  return typeof data === "object" && data !== null && (data as { kind?: unknown }).kind === INSPECTION_REPORT_KIND;
}
