import type { PowerLoomDb, localItem } from "@powerloom/db";
import { sql } from "drizzle-orm";
import type { CaseResult } from "../models/autotest/CaseResult";
import type { TestReport } from "../models/autotest/TestReport";
import { recordingRefOf } from "../recordings/recordingPaths";

type ItemRow = typeof localItem.$inferSelect;

interface KeptCase {
  case: string;
  artifacts: string[];
}

// A report keeps a case of an earlier run without running it again: the result names the case, with no recording files.
// The page shows that case with the files of the newest earlier report of the same task that has some for it. Read-time
// only: the stored report is not changed.
export async function withKeptRecordings<T extends ItemRow>(db: PowerLoomDb, row: T): Promise<T> {
  const report = reportOf(row);
  const cases = report ? unrecordedCases(report) : [];

  if (!report || row.parentId === null || cases.length === 0) {
    return row;
  }

  const kept = await earlierRecordings(db, row.parentId, row.createdAt, cases);

  return kept.length === 0 ? row : { ...row, data: { ...(row.data as object), report: { ...report, results: report.results.map((result) => withArtifacts(result, kept)) } } };
}

function reportOf(row: ItemRow): TestReport | null {
  const report = row.kind === "test-report" ? (row.data as { report?: TestReport } | null)?.report : undefined;

  return report && Array.isArray(report.results) ? report : null;
}

// The titles of the results whose files are none a recording link can be made of.
function unrecordedCases(report: TestReport): string[] {
  return [...new Set(report.results.filter((result) => !hasRecording(result)).map((result) => result.case))];
}

function hasRecording(result: CaseResult): boolean {
  return result.artifacts.some((path) => recordingRefOf(path) !== null);
}

function withArtifacts(result: CaseResult, kept: KeptCase[]): CaseResult {
  const earlier = hasRecording(result) ? undefined : kept.find((entry) => entry.case === result.case);

  return earlier ? { ...result, artifacts: earlier.artifacts } : result;
}

async function earlierRecordings(db: PowerLoomDb, taskId: string, before: Date, cases: string[]): Promise<KeptCase[]> {
  const titles = sql.join(cases.map((title) => sql`${title}`), sql`, `);
  const result = await db.execute<KeptCase & Record<string, unknown>>(sql`
    select distinct on (r->>'case') r->>'case' as "case", r->'artifacts' as artifacts
    from local_item tr
    cross join jsonb_array_elements(case when jsonb_typeof(tr.data->'report'->'results') = 'array' then tr.data->'report'->'results' else '[]'::jsonb end) r
    where tr.parent_id = ${taskId} and tr.kind = 'test-report' and tr.status <> 'deleted' and tr.created_at < ${before}
      and r->>'case' in (${titles})
      and (case when jsonb_typeof(r->'artifacts') = 'array' then jsonb_array_length(r->'artifacts') else 0 end) > 0
    order by r->>'case', tr.created_at desc`);

  return result.rows;
}
