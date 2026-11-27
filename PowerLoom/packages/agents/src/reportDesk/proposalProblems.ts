import type { ProposalType } from "./models/ProposalType";
import type { ReportProposal } from "./models/ReportProposal";

type TypedField = "default" | "options" | "fault" | "planned" | "happened" | "duplicateOf";

// The fields only one type of proposal has, and needs.
const FIELDS_OF_TYPE: Partial<Record<ProposalType, TypedField[]>> = {
  question: ["default", "options"],
  www: ["fault", "planned", "happened"],
  duplicate: ["duplicateOf"],
};

const HEADING_LINE = /^\s*#/m;

/** Why the author couldn't approve the proposal as it is; empty when they could. */
export function proposalProblems(proposal: ReportProposal): string[] {
  return [...missingFields(proposal), ...strayFields(proposal), ...headingProblems(proposal)];
}

function missingFields(proposal: ReportProposal): string[] {
  return (FIELDS_OF_TYPE[proposal.type] ?? [])
    .filter((field) => !isFilled(proposal[field]))
    .map((field) => `type ${proposal.type} needs ${field}`);
}

function strayFields(proposal: ReportProposal): string[] {
  return Object.entries(FIELDS_OF_TYPE)
    .filter(([type]) => type !== proposal.type)
    .flatMap(([type, fields]) => filledFields(proposal, fields).map((field) => `${field} goes with type ${type} only`));
}

function filledFields(proposal: ReportProposal, fields: TypedField[]): TypedField[] {
  return fields.filter((field) => isFilled(proposal[field]));
}

// A register record is one heading and its lines: a heading line in its text would start a record of its own.
function headingProblems(proposal: ReportProposal): string[] {
  return HEADING_LINE.test(proposal.text) ? ["text has no heading lines (a line starting with #)"] : [];
}

function isFilled(value: string | string[] | undefined): boolean {
  return value !== undefined && value.length > 0;
}
