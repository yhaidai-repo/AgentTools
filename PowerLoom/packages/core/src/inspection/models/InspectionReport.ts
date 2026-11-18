import type { InspectionVerdict } from "./InspectionVerdict";
import type { InspectionEntry } from "./InspectionEntry";
import type { InspectionCounts } from "./InspectionCounts";

// What the Inspector writes in write_result's data: a fixed form, never free text for the rest of the team to follow.
export interface InspectionReport {
  kind: "inspection-report";
  file: { name: string; sha256: string };
  type: string;
  contents: InspectionEntry[];
  verdict: InspectionVerdict;
  counts: InspectionCounts;
  evidence: string[];
  summary: string;
}
