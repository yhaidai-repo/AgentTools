import type { WwwRecord } from "@powerloom/vault";
import type { ProjectRegisterRecord } from "../models/ProjectRegisterRecord";
import type { RegisterRow } from "../models/RegisterRow";
import { WWW_LOG_PATH, isOpenWww } from "./vaultRegisters";

export const REGISTERS = [
  { key: "www", label: "What went wrong" },
  { key: "issues", label: "Known issues" },
  { key: "questions", label: "Open questions" },
] as const;

export type RegisterKey = (typeof REGISTERS)[number]["key"];

// Facts are a register of their own for the readers (the registers command and read_ref); the Maintenance tab lists the three above.
export const FACTS_REGISTER = { key: "facts", label: "Facts" } as const;
export const READABLE_REGISTER_KEYS = ["www", "issues", "questions", FACTS_REGISTER.key] as const;
export type ReadableRegisterKey = (typeof READABLE_REGISTER_KEYS)[number];

export function wwwRows(records: WwwRecord[]): RegisterRow[] {
  return records.map((record) => ({
    ...(record.workItems?.length ? { workItems: record.workItems } : {}),
    key: record.id,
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

// A fact: Current or Stale while it is live, Retired once closed; its re-check date and where it was checked come with it.
export function factRows(records: ProjectRegisterRecord[]): RegisterRow[] {
  return registerRows(records).map((row, index) => ({ ...row, facts: factLines(records[index]), needsAttention: records[index].status.toLowerCase() === "stale" }));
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
  return records.map((record) => ({
    ...(record.workItems?.length ? { workItems: record.workItems } : {}),
    key: `${record.project}-${record.id}`,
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
