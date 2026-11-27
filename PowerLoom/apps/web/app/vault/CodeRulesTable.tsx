"use client";

import { useState } from "react";
import { promoteCandidateOf, replacementsFor, retireTargetOf } from "@/lib/codeRuleChoices";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import type { RuleChoice } from "@/models/RuleChoice";
import { PromoteRulesButton } from "./PromoteRulesButton";
import { RetireRuleButton } from "./RetireRuleButton";

interface CodeRulesTableProps {
  rows: CodeRuleRow[];
  noteLinks: Record<string, string | null>;
  replacementsByNote: Record<string, RuleChoice[]>;
  categories: string[];
}

interface RuleRowProps {
  href: string | null;
  row: CodeRuleRow;
  replacements: RuleChoice[];
  isSelected: boolean;
  onToggle: (key: string) => void;
  onDone: (message: string) => void;
}

const ORIGIN_WORDS: Record<CodeRuleRow["origin"], string> = {
  decision: "From a fix you declined",
  lesson: "Missed in a review",
  hand: "Added by hand",
};

// Only a repo rule in use can be made global.
function isSelectable(row: CodeRuleRow): boolean {
  return row.isActive && row.repo !== null;
}

function hasFold(row: CodeRuleRow): boolean {
  return row.why !== "" || row.example !== null || row.sources.length > 0 || row.quote !== "";
}

// The rules in four columns (user decision 2026-11-27): the rule's id with its note, the title with where it comes from and
// what it covers, the status, and when it was added. Why, example and sources fold under the row. Ids stay visible because
// reviews and skills cite rules by id.
export function CodeRulesTable({ rows, noteLinks, replacementsByNote, categories }: CodeRulesTableProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const selected = rows.filter((row) => selectedKeys.includes(row.key));

  function toggle(key: string): void {
    setSelectedKeys((keys) => (keys.includes(key) ? keys.filter((chosen) => chosen !== key) : [...keys, key]));
  }

  function promoted(text: string): void {
    setSelectedKeys([]);
    setMessage(text);
  }

  return (
    <>
      <div className="code-rules-bar">
        {selected.length > 0 ? <span><b className="selection-count">{selected.length}</b> selected</span> : <span className="hint">Select repo rules that hold for every repo to make one global rule.</span>}
        <PromoteRulesButton rules={selected.map(promoteCandidateOf)} categories={categories} onDone={promoted} />
      </div>
      {message && <p className="muted" role="status">{message}</p>}
      <div className="panel">
        <table className="data-table vault-table code-rules-table">
          <thead>
            <tr><th className="col-rule">Rule</th><th><span className="visually-hidden">Title</span></th><th className="col-status">Status</th><th className="col-when num">Added</th><th className="col-actions"><span className="visually-hidden">Actions</span></th></tr>
          </thead>
          <tbody>
            {rows.map((row) => <RuleRow key={row.key} href={noteLinks[row.path] ?? null} row={row} replacements={replacementsFor(row, replacementsByNote)} isSelected={selected.includes(row)} onToggle={toggle} onDone={setMessage} />)}
          </tbody>
        </table>
      </div>
    </>
  );
}

function RuleRow({ href, row, replacements, isSelected, onToggle, onDone }: RuleRowProps) {
  return (
    <tr className={row.isActive ? undefined : "settled"}>
      <td className="col-rule">
        {isSelectable(row) && <input type="checkbox" checked={isSelected} onChange={() => onToggle(row.key)} aria-label={`Select ${row.id}`} />}
        {href ? <a href={href}><span className="id">{row.id}</span></a> : <span className="id">{row.id}</span>}
        <span className="project-tag">{row.repo ?? "Global"}</span>
      </td>
      <td className="title">
        <span className="register-title">{row.title}</span>
        <div className="row-facts">
          <span>{ORIGIN_WORDS[row.origin]}</span>
          <span>{row.category}</span>
          {row.appliesTo && <span>{row.appliesTo}</span>}
        </div>
        {hasFold(row) && <RuleDetails row={row} />}
      </td>
      <td className="col-status"><span className={`register-status ${row.isActive ? "open" : "resolved"}`}>{row.statusLabel}</span></td>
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
