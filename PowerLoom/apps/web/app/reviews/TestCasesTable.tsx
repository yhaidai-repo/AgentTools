"use client";

import { Fragment, useState, useTransition } from "react";
import { TableSectionRow } from "@/components/TableSectionRow";
import { bandStyle } from "@/components/TableBandRow";
import { isFeatureSelectable } from "@/lib/testCaseBands";
import { countText, sectionSize, startsSection } from "@/lib/tableBands";
import type { TestCaseBand } from "@/models/TestCaseBand";
import { TestCaseRowView } from "./TestCaseRowView";
import { runRegressionServerAction } from "./testCaseActions";

interface TestCasesTableProps {
  bands: TestCaseBand[];
  noteLinks: Record<string, string | null>;
  /** The case opened when the tab loads (a link to one case). */
  openKey: string | null;
}

interface Selection {
  repo: string;
  features: string[];
}

const COLUMNS = 4;

const repoOf = (band: TestCaseBand) => band.repo;

// Each repo is named once and each feature is a coloured band (no row repeats what its group says). Ticking features of one
// repo offers their regression run; ticking one of another repo starts a new selection.
export function TestCasesTable({ bands, noteLinks, openKey }: TestCasesTableProps) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [opened, setOpened] = useState<string | null>(openKey);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggleFeature(band: TestCaseBand) {
    setSelection((current) => withFeature(current, band));
  }

  function run() {
    if (selection === null) {
      return;
    }

    startTransition(async () => {
      const result = await runRegressionServerAction(selection);

      setMessage(result.message);

      if (result.ok) {
        setSelection(null);
      }
    });
  }

  return (
    <>
      {selection !== null && (
        <div className="code-rules-bar" role="region" aria-label="Selected features">
          <span><b className="selection-count">{selection.features.length}</b> {selection.features.length === 1 ? "feature" : "features"} of {selection.repo}</span>
          <button type="button" disabled={isPending} onClick={run}>{isPending ? "Starting…" : "Run regression"}</button>
          <button type="button" className="link-button" onClick={() => setSelection(null)}>Clear</button>
        </div>
      )}
      {message && <p className="muted" role="status">{message}</p>}
      <div className="panel">
        <table className="data-table code-rules-table test-cases-table">
          <thead>
            <tr>
              <th className="col-rule">Case</th>
              <th>Title</th>
              <th className="col-result">Last result</th>
              <th className="col-actions"><span className="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {bands.map((band, index) => (
              <Fragment key={`${band.repo}/${band.feature}`}>
                {startsSection(bands, index, repoOf) && <TableSectionRow label={band.repo} count={countText(sectionSize(bands, band.repo, repoOf), "case")} colSpan={COLUMNS} />}
                <FeatureBandRow band={band} isTicked={isTicked(selection, band)} onToggle={toggleFeature} />
                {band.rows.map((row) => <TestCaseRowView key={row.key} row={row} color={band.color} noteLink={noteLinks[row.path] ?? null} isOpen={opened === row.key} onToggle={(key) => setOpened(opened === key ? null : key)} onDone={setMessage} />)}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function FeatureBandRow({ band, isTicked, onToggle }: { band: TestCaseBand; isTicked: boolean; onToggle: (band: TestCaseBand) => void }) {
  return (
    <tr className="table-band-row" style={bandStyle(band.color)}>
      <th colSpan={COLUMNS}>
        <label className="band-tick">
          {isFeatureSelectable(band) && <input type="checkbox" checked={isTicked} onChange={() => onToggle(band)} aria-label={`Select ${band.feature} for a regression run`} />}
          <span className="table-band-name">{band.feature}</span>
        </label>
        <span className="table-band-count">{countText(band.rows.length, "case")}</span>
        <span className="table-band-note">{noteOf(band)}</span>
      </th>
    </tr>
  );
}

function noteOf(band: TestCaseBand): string {
  const notes = band.featureNotes.length === 0 ? "no feature notes" : band.featureNotes.join(", ");

  return `${band.activeCount} in use · ${notes}`;
}

function isTicked(selection: Selection | null, band: TestCaseBand): boolean {
  return selection !== null && selection.repo === band.repo && selection.features.includes(band.feature);
}

// A feature of another repo starts a new selection; one already ticked is unticked.
function withFeature(current: Selection | null, band: TestCaseBand): Selection | null {
  if (current === null || current.repo !== band.repo) {
    return { repo: band.repo, features: [band.feature] };
  }

  const features = current.features.includes(band.feature) ? current.features.filter((name) => name !== band.feature) : [...current.features, band.feature];

  return features.length === 0 ? null : { repo: band.repo, features };
}
