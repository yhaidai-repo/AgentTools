import type { WwwRecord } from "@powerloom/vault";
import type { FactFindingLink } from "../models/FactFindingLink";
import type { ProjectRegisterRecord } from "../models/ProjectRegisterRecord";
import type { RegisterRow } from "../models/RegisterRow";
import { factFindingKey } from "./factFindings";
import { WWW_LOG_PATH, isOpenWww } from "./vaultRegisters";

export const REGISTERS = [
  { key: "www", label: "What went wrong" },
  { key: "issues", label: "Known issues" },
  { key: "questions", label: "Open questions" },
  { key: "facts", label: "Facts" },
] as const;

export type RegisterKey = (typeof REGISTERS)[number]["key"];

export const READABLE_REGISTER_KEYS = ["www", "issues", "questions", "facts"] as const;
export type ReadableRegisterKey = (typeof READABLE_REGISTER_KEYS)[number];

// A log can hold one id twice by mistake: the key still has to be unique, or React keeps rows of another register.
export function wwwRows(records: WwwRecord[]): RegisterRow[] {
  return records.map((record, index) => ({
    ...(record.workItems?.length ? { workItems: record.workItems } : {}),
    key: `${record.id}-${index}`,
    id: record.id,
    project: record.project,
    title: record.title,
    path: WWW_LOG_PATH,
    facts: [record.kind, `fault: ${record.fault}`],
    status: record.status,
    isOpen: isOpenWww(record),
    needsAttention: isOpenWww(record),
    date: record.created,
  }));
}

// A fact: Current or Stale while it is live, Retired once closed; its re-check date and where it was checked come with it,
// and the open finding the review raised for a Stale one (`findings`, by factFindingKey): a fact that is not Stale shows none.
export function factRows(records: ProjectRegisterRecord[], findings: ReadonlyMap<string, FactFindingLink> = new Map()): RegisterRow[] {
  return registerRows(records).map((row, index) => {
    const isStale = records[index].status.toLowerCase() === "stale";
    const finding = isStale ? findings.get(factFindingKey(records[index].path, records[index].id)) : undefined;

    return { ...row, facts: factLines(records[index]), needsAttention: isStale, ...(finding ? { finding } : {}) };
  });
}

function factLines(fact: ProjectRegisterRecord): string[] {
  const lines = [
    fact.recheckAfter ? `re-check after ${fact.recheckAfter}` : "",
    fact.checkedIn ? `checked in: ${fact.checkedIn}` : "",
    fact.staleBecause ? `stale because: ${fact.staleBecause}` : "",
  ];

  return lines.filter(Boolean);
}

export function registerRows(records: ProjectRegisterRecord[]): RegisterRow[] {
  return records.map((record, index) => ({
    ...(record.workItems?.length ? { workItems: record.workItems } : {}),
    key: `${record.project}-${record.id}-${index}`,
    id: record.id,
    project: record.project,
    title: record.title,
    path: record.path,
    facts: [],
    status: record.status || (record.resolved ? "Resolved" : "Open"),
    isOpen: !record.resolved,
    needsAttention: false,
    date: record.updated,
  }));
}
