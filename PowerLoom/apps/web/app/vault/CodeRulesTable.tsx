"use client";

import { Fragment, useState } from "react";
import { TableBandRow, bandStyle } from "@/components/TableBandRow";
import { TableSectionRow } from "@/components/TableSectionRow";
import { codeRuleBandsOf } from "@/lib/codeRuleBands";
import { promoteCandidateOf, replacementsFor, retireTargetOf } from "@/lib/codeRuleChoices";
import { countText, sectionSize, startsSection } from "@/lib/tableBands";
import type { CodeRuleBand } from "@/models/CodeRuleBand";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import type { RuleChoice } from "@/models/RuleChoice";
import { PromoteRulesButton } from "./PromoteRulesButton";
import { RetireRuleButton } from "./RetireRuleButton";

interface CodeRulesTableProps {
  rows: CodeRuleRow[];
  noteLinks: Record<string, string | null>;
  replacementsByNote: Record<string, RuleChoice[]>;
  /** The categories a global rule can go under. */
  categories: string[];
  /** Every category in use, for the bands' colours. */
  bandCategories: string[];
}

interface RuleRowProps {
  href: string | null;
  row: CodeRuleRow;
  color: string;
  replacements: RuleChoice[];
  isSelected: boolean;
  onToggle: (key: string) => void;
  onDone: (message: string) => void;
}

const COLUMNS = 5;

const ORIGIN_WORDS: Record<CodeRuleRow["origin"], string> = {
  decision: "From a fix you declined",
  lesson: "Missed in a review",
  hand: "Added by hand",
};

const noteOf = (band: CodeRuleBand) => band.noteLabel;

// Only a repo rule in use can be made global.
function isSelectable(row: CodeRuleRow): boolean {
  return row.isActive && row.repo !== null;
}

function hasFold(row: CodeRuleRow): boolean {
  return row.why !== "" || row.example !== null || row.sources.length > 0 || row.quote !== "";
}

// Each note is named once and each category is a coloured band (user, 2026-11-28: no row repeats what its group says), so a
// row holds only its own facts: id, rule, how it came, what it covers, and a Retired mark when it no longer applies. Ids stay
// visible because reviews and skills cite rules by id. The Make global bar shows only while repo rules are ticked.
export function CodeRulesTable({ rows, noteLinks, replacementsByNote, categories, bandCategories }: CodeRulesTableProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const selected = rows.filter((row) => selectedKeys.includes(row.key));
  const bands = codeRuleBandsOf(rows, bandCategories);

  function toggle(key: string): void {
    setSelectedKeys((keys) => (keys.includes(key) ? keys.filter((chosen) => chosen !== key) : [...keys, key]));
  }

  function promoted(text: string): void {
    setSelectedKeys([]);
    setMessage(text);
  }

  return (
    <>
      {selected.length > 0 && (
        <div className="code-rules-bar" role="region" aria-label="Selected rules">
          <span><b className="selection-count">{selected.length}</b> selected</span>
          <PromoteRulesButton rules={selected.map(promoteCandidateOf)} categories={categories} onDone={promoted} />
          <button type="button" className="link-button" onClick={() => setSelectedKeys([])}>Clear</button>
        </div>
      )}
      {message && <p className="muted" role="status">{message}</p>}
      <div className="panel">
        <table className="data-table code-rules-table">
          <thead>
            <tr>
              <th className="col-select"><span className="visually-hidden">Select</span></th>
              <th className="col-rule">Rule</th>
              <th><span className="visually-hidden">Text</span></th>
              <th className="col-when num">Added</th>
              <th className="col-actions"><span className="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {bands.map((band, index) => (
              <Fragment key={`${band.noteLabel}/${band.category}`}>
                {startsSection(bands, index, noteOf) && <TableSectionRow label={band.noteLabel} count={countText(sectionSize(bands, band.noteLabel, noteOf), "rule")} colSpan={COLUMNS} />}
                <TableBandRow name={band.category} count={countText(band.rows.length, "rule")} color={band.color} colSpan={COLUMNS} />
                {band.rows.map((row) => <RuleRow key={row.key} href={noteLinks[row.path] ?? null} row={row} color={band.color} replacements={replacementsFor(row, replacementsByNote)} isSelected={selected.includes(row)} onToggle={toggle} onDone={setMessage} />)}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function RuleRow({ href, row, color, replacements, isSelected, onToggle, onDone }: RuleRowProps) {
  return (
    <tr className={row.isActive ? "table-band-member" : "table-band-member settled"} style={bandStyle(color)}>
      <td className="col-select">{isSelectable(row) && <input type="checkbox" checked={isSelected} onChange={() => onToggle(row.key)} aria-label={`Select ${row.id}`} />}</td>
      <td className="col-rule">{href ? <a href={href} className="id">{row.id}</a> : <span className="id">{row.id}</span>}</td>
      <td className="title">
        <span className="register-title">{row.title}{!row.isActive && <span className="register-status resolved">{row.statusLabel}</span>}</span>
        <div className="row-facts">
          <span>{ORIGIN_WORDS[row.origin]}</span>
          {row.appliesTo && <span>Covers {row.appliesTo}</span>}
        </div>
        {hasFold(row) && <RuleDetails row={row} />}
      </td>
      <td className="col-when num">{row.created ?? ""}</td>
      <td className="col-actions">{row.isActive && <RetireRuleButton rule={retireTargetOf(row)} replacements={replacements} onDone={onDone} />}</td>
    </tr>
  );
}

function RuleDetails({ row }: { row: CodeRuleRow }) {
  return (
    <details className="rule-details">
      <summary>Why and example</summary>
      {row.why && <p><b>Why</b> {row.why}</p>}
      {row.example && <CodeSample label="Do" code={row.example.do} />}
      {row.example?.dont && <CodeSample label="Don't" code={row.example.dont} />}
      {row.sources.length > 0 && <div><b>Sources</b>{row.sources.map((source) => <div key={source}>{source}</div>)}</div>}
      {row.quote && <p><b>Quote</b> {row.quote}</p>}
    </details>
  );
}

function CodeSample({ label, code }: { label: string; code: string }) {
  return (
    <div>
      <b>{label}</b>
      <pre><code>{code}</code></pre>
    </div>
  );
}
