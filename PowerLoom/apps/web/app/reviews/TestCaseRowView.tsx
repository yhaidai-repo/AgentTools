"use client";

import { useState, useTransition } from "react";
import { bandStyle } from "@/components/TableBandRow";
import type { TestCaseRow } from "@/models/TestCaseRow";
import { RetireCaseDialog } from "./RetireCaseDialog";
import { TestCaseDetails } from "./TestCaseDetails";
import { approveTestCaseServerAction } from "./testCaseActions";

interface TestCaseRowViewProps {
  row: TestCaseRow;
  color: string;
  noteLink: string | null;
  isOpen: boolean;
  onToggle: (key: string) => void;
  onDone: (message: string) => void;
}

const ORIGIN_WORDS: Record<TestCaseRow["origin"], string> = {
  agent: "Written by an agent",
  hand: "Added by hand",
  ado: "From Azure DevOps",
};

const VERDICT_WORDS: Record<string, string> = { pass: "Passed", fail: "Failed", blocked: "Blocked", not_run: "Not run" };

// The title opens the case; Approve (a Draft) and Retire (any case in use) change it through PowerLoom.
export function TestCaseRowView({ row, color, noteLink, isOpen, onToggle, onDone }: TestCaseRowViewProps) {
  const [isRetiring, setIsRetiring] = useState(false);
  const [isPending, startTransition] = useTransition();
  const isRetired = row.status === "Retired";

  function approve() {
    startTransition(async () => onDone((await approveTestCaseServerAction({ repo: row.repo, id: row.id })).message));
  }

  function retired(message: string) {
    setIsRetiring(false);
    onDone(message);
  }

  return (
    <>
      <tr className={isRetired ? "table-band-member settled" : "table-band-member"} style={bandStyle(color)}>
        <td className="col-rule"><span className="id">{row.id}</span></td>
        <td className="title">
          <button type="button" className="link-button case-title" aria-expanded={isOpen} onClick={() => onToggle(row.key)}>{row.title}</button>
          {row.status === "Draft" && <span className="register-status attention">Draft</span>}
          {isRetired && <span className="register-status resolved">Retired</span>}
          <div className="row-facts"><span>{ORIGIN_WORDS[row.origin]}</span></div>
        </td>
        <td className="col-result">{row.verdict === null ? <span className="muted">Never run</span> : <><span className={`case-verdict ${row.verdict}`}>{VERDICT_WORDS[row.verdict]}</span> <span className="muted">{row.resultDetail}</span></>}</td>
        <td className="col-actions">
          {row.status === "Draft" && <button type="button" className="link-button" aria-label={`Approve ${row.id}`} disabled={isPending} onClick={approve}>Approve</button>}
          {!isRetired && <button type="button" className="link-button retire-button" aria-label={`Retire ${row.id}`} onClick={() => setIsRetiring(true)}>Retire</button>}
          {isRetiring && <RetireCaseDialog testCase={row} onDone={retired} onCancel={() => setIsRetiring(false)} />}
        </td>
      </tr>
      {isOpen && <tr className="case-details-row"><td colSpan={4}><TestCaseDetails testCase={row} noteLink={noteLink} /></td></tr>}
    </>
  );
}
