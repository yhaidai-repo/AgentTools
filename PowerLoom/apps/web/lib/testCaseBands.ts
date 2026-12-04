import type { TestCaseBand } from "@/models/TestCaseBand";
import type { TestCaseFeatureInfo } from "@/models/TestCaseFeatureInfo";
import type { TestCaseRow } from "@/models/TestCaseRow";
import { categoryColorOf } from "./categoryColors";

// Rows already in their order (repo, then feature) become one band per repo and feature; `features` are all in use, so a filter
// never repaints a band. `info` carries what a band shows of its whole feature.
export function testCaseBandsOf(rows: TestCaseRow[], info: TestCaseFeatureInfo[], features: string[]): TestCaseBand[] {
  return rows.reduce<TestCaseBand[]>((bands, row) => withRow(bands, row, info, features), []);
}

export function isFeatureSelectable(band: TestCaseBand): boolean {
  return band.activeCount > 0;
}

function withRow(bands: TestCaseBand[], row: TestCaseRow, info: TestCaseFeatureInfo[], features: string[]): TestCaseBand[] {
  const last = bands.at(-1);

  if (last && last.repo === row.repo && last.feature === row.feature) {
    return [...bands.slice(0, -1), { ...last, rows: [...last.rows, row] }];
  }

  const feature = info.find((entry) => entry.repo === row.repo && entry.feature === row.feature);

  return [...bands, { repo: row.repo, feature: row.feature, color: categoryColorOf(features, row.feature), activeCount: feature?.active ?? 0, featureNotes: feature?.featureNotes ?? [], rows: [row] }];
}
