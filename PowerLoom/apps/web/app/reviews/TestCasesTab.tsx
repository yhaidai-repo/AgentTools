import { Pager } from "@/components/Pager";
import { getDb } from "@/lib/db";
import { obsidianDocsLink } from "@/lib/obsidian";
import { testCaseBandsOf } from "@/lib/testCaseBands";
import { readTestCaseNotes } from "@/lib/testCaseNotes";
import { filterTestCaseFiles, testCaseFeatureInfoOf, testCaseFeaturesOf, testCaseFilterOf, testCaseReposOf, testCaseRowsOf } from "@/lib/testCaseRows";
import { testCasesUrl } from "@/lib/testCasesUrl";
import type { TestCaseRow } from "@/models/TestCaseRow";
import { TestCaseFilters } from "./TestCaseFilters";
import { TestCasesTable } from "./TestCasesTable";

const PAGE_SIZES = [25, 50, 100];

export type TestCasesParams = { repo?: string; feature?: string; result?: string; q?: string; case?: string; page?: string; size?: string };

// The vault's test cases (user decision 2026-12-03): every case of the repos' feature notes, to read, filter, approve or retire,
// and to replay a feature's Active cases as a regression run.
export async function TestCasesTab({ root, vault, params }: { root: string; vault: string; params: TestCasesParams }) {
  const all = await readTestCaseNotes(getDb(), vault, root);

  if (all.length === 0) {
    return <p className="quiet-line">No test cases yet. A test run saves the cases it plans for a feature.</p>;
  }

  const filter = testCaseFilterOf(params, all);
  const rows = testCaseRowsOf(filterTestCaseFiles(all, filter));
  const size = PAGE_SIZES.includes(Number(params.size)) ? Number(params.size) : PAGE_SIZES[0];
  const pages = Math.max(Math.ceil(rows.length / size), 1);
  const page = Math.min(pageOf(rows, params, size), pages);
  const pageRows = rows.slice((page - 1) * size, page * size);
  const bands = testCaseBandsOf(pageRows, testCaseFeatureInfoOf(all), testCaseFeaturesOf(all, "all"));

  return (
    <>
      <TestCaseFilters filter={filter} repos={testCaseReposOf(all)} features={testCaseFeaturesOf(all, filter.repo)} />
      {rows.length === 0 ? <p className="quiet-line">No case matches these filters.</p> : <TestCasesTable bands={bands} noteLinks={noteLinksOf(pageRows, vault)} openKey={params.case ?? null} />}
      {rows.length > size && <Pager page={page} size={size} sizes={PAGE_SIZES} pages={pages} total={rows.length} noun="cases" hrefOf={(change) => testCasesUrl({ ...filter, page: change.page, size: change.size ?? size })} />}
    </>
  );
}

// The page of the case a link opens, else the page asked for.
function pageOf(rows: TestCaseRow[], params: TestCasesParams, size: number): number {
  const index = rows.findIndex((row) => row.key === params.case);

  return index < 0 ? Math.max(Number(params.page) || 1, 1) : Math.floor(index / size) + 1;
}

// Resolved here because the table is a client component and the link reads the server's environment.
function noteLinksOf(rows: TestCaseRow[], vault: string): Record<string, string | null> {
  return Object.fromEntries(rows.map((row) => [row.path, obsidianDocsLink(row.path, vault)]));
}
