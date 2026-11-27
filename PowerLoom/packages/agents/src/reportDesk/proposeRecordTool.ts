import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import { PROPOSAL_TYPES } from "./models/ProposalType";
import type { ReportDeskDraft } from "./models/ReportDeskDraft";
import { proposalProblems } from "./proposalProblems";

const MAX_TITLE_CHARS = 120;
const MAX_TEXT_CHARS = 600;
const MAX_REASON_CHARS = 300;
const MAX_ENTRIES = 10;
const MAX_ENTRY_CHARS = 300;
const ONE_LINE = /^[^\r\n]*$/;
const RECORD_ID = /^(KI|OQ|WWW)-\d+$/;

function oneLine(maxChars: number) {
  return z.string().trim().min(1).max(maxChars).regex(ONE_LINE, "one line");
}

function paragraph(maxChars: number) {
  return z.string().trim().min(1).max(maxChars);
}

const INPUT = {
  type: z.enum(PROPOSAL_TYPES).describe("issue: a new known issue; question: a new open question, a decision the author has to take; www: a What-went-wrong record of a mistake or complaint; duplicate: an existing record already says it; none: nothing to record"),
  title: oneLine(MAX_TITLE_CHARS).describe("The record's title; for duplicate or none, what the report is about"),
  text: paragraph(MAX_TEXT_CHARS).describe("The record's text in your own words, without heading lines; for duplicate, what the report adds; for none, why nothing is recorded"),
  default: z.array(oneLine(MAX_ENTRY_CHARS)).max(MAX_ENTRIES).default([]).describe("question only: what applies while nobody answers"),
  options: z.array(oneLine(MAX_ENTRY_CHARS)).max(MAX_ENTRIES).default([]).describe("question only: the choices"),
  fault: z.enum(["Human", "Agent"]).optional().describe("www only: who made the mistake"),
  planned: paragraph(MAX_TEXT_CHARS).optional().describe("www only: what should have happened"),
  happened: paragraph(MAX_TEXT_CHARS).optional().describe("www only: what happened instead"),
  duplicateOf: z.string().trim().regex(RECORD_ID, "a record id such as KI-012").optional().describe("duplicate only: the existing record's id, e.g. KI-012, OQ-003 or WWW-007"),
  reason: paragraph(MAX_REASON_CHARS).optional().describe("Why this type, for the author"),
};

// propose_record: the record the author may approve. Only noted here; the run's commit puts it on the received report.
export function createProposeRecordTool(draft: ReportDeskDraft): ToolDefinition<any> {
  return defineTool({
    name: "propose_record",
    description: "Propose what to record for this problem report. The author reviews it on the report and it is written only if they approve; each call replaces the earlier one.",
    input: INPUT,
    handler: async (proposal) => {
      const problems = proposalProblems(proposal);

      if (problems.length > 0) {
        return { text: `Proposal not recorded, fix and call again: ${problems.join("; ")}.`, isError: true };
      }

      draft.proposal = proposal;

      return { text: `Proposal recorded (${proposal.type}); it is put on the report when your run succeeds.` };
    },
    annotations: { readOnly: false },
    replayOnResume: true,
  });
}
