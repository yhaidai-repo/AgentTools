import type { z } from "zod";
import type { reportProblemInput } from "../problemReports/reportProblemInput";

/** What a chat says about a problem; `problem.report` adds the diagnostics and reads the attachments. */
export type ReportProblemInput = z.infer<typeof reportProblemInput>;
