import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { ITEM_TEXT_LIMITS, findingTextProblems, optionalAnswerForm } from "@powerloom/core";
import { z } from "zod";
import { checkedForm } from "./forms/checkedForm";
import type { AgentDeps } from "./models/AgentDeps";
import type { FindingDraft } from "./techWriter/models/FindingDraft";

// The tools vault agents (tech-writer, vault review) report findings with: collected in memory, items after a successful run.
export function createFindingTools(deps: AgentDeps, findings: FindingDraft[]): ToolDefinition<any>[] {
  return [recordFindingTool(findings), ...(deps.listRegister ? [listRegisterTool(deps.listRegister)] : [])];
}

function recordFindingTool(findings: FindingDraft[]) {
  return defineTool({
    name: "record_finding",
    annotations: { readOnly: false },
    description: `Report something only a person can settle: an open question (business rule, missing spec, docs vs code) or a known issue (a likely defect). The user reviews it and may submit it to the project's register. Don't put it into a note as a guess. A finding is short and has a fixed shape: text (what was found), impact, suggested_action, each 1-2 sentences of at most ${ITEM_TEXT_LIMITS.finding} characters, and evidence as references or links (at most ${ITEM_TEXT_LIMITS.evidenceEntries}, ${ITEM_TEXT_LIMITS.evidenceEntry} characters each). A finding over a limit is refused with the field to shorten.`,
    input: {
      type: z.enum(["question", "issue"]),
      project: z.string().min(1).describe("Project key, e.g. shop or crm"),
      title: z.string().min(1).describe("A question for questions, a short defect name for issues"),
      text: z.string().min(1).describe(`Finding: what was found, 1-2 sentences, at most ${ITEM_TEXT_LIMITS.finding} characters, with the symbols involved`),
      impact: z.string().min(1).describe(`Impact: what it changes if nothing is done, 1-2 sentences, at most ${ITEM_TEXT_LIMITS.impact} characters`),
      suggested_action: z.string().min(1).describe(`Suggested action: what the person should do, 1-2 sentences, at most ${ITEM_TEXT_LIMITS.action} characters`),
      evidence: z.array(z.string().min(1)).default([]).describe(`References or links that back it (RUN-<id>, TASK-<id>, a docs note path, a URL), at most ${ITEM_TEXT_LIMITS.evidenceEntries}, ${ITEM_TEXT_LIMITS.evidenceEntry} characters each; no quotes or long text`),
      default: z.array(z.string()).default([]).describe("Questions: what holds until it is answered"),
      options: z.array(z.string()).default([]).describe(`Questions: the possible answers, each at most ${ITEM_TEXT_LIMITS.option} characters`),
      form: optionalAnswerForm,
    },
    handler: async (input) => {
      const form = checkedForm(input.form);
      const draft = findingDraftOf(input);
      const tooLong = findingTextProblems(draft);

      if (tooLong.length > 0) {
        return { text: `Not noted, shorten and call record_finding again:\n- ${tooLong.join("\n- ")}`, isError: true };
      }

      if (!form.ok) {
        return { text: `Not noted: ${form.error}`, isError: true };
      }

      findings.push({ ...draft, form: form.value });

      return { text: `Finding ${findings.length} noted for the user's review.` };
    },
    replayOnResume: true,
  });
}

interface FindingInput {
  type: FindingDraft["type"];
  project: string;
  title: string;
  text: string;
  impact?: string;
  suggested_action?: string;
  evidence?: string[];
  default?: string[];
  options?: string[];
}

// A live call is checked by the schema, which requires the impact and the suggested action. A resumed run takes its earlier
// calls again straight into the handler (replayOnResume), so a call from before they existed reaches it without them: it is
// rebuilt as it was, with those parts empty, instead of failing the replay.
function findingDraftOf(input: FindingInput): FindingDraft {
  return {
    type: input.type,
    project: input.project,
    title: input.title,
    text: input.text,
    impact: input.impact ?? "",
    action: input.suggested_action ?? "",
    evidence: input.evidence ?? [],
    default: input.default ?? [],
    options: input.options ?? [],
  };
}

function listRegisterTool(listRegister: NonNullable<AgentDeps["listRegister"]>) {
  return defineTool({
    name: "list_register",
    annotations: { readOnly: true },
    description: "List a project's open questions, known issues or facts (id, title, status), so you don't report or propose what is already recorded.",
    input: {
      project: z.string().min(1),
      kind: z.enum(["questions", "issues", "facts"]),
    },
    handler: async (input) => {
      const records = await listRegister(input.project, input.kind);
      const lines = records.map((record) => `- ${record.id} (${record.status}): ${record.title}`);

      return { text: lines.join("\n") || "The register has no records." };
    },
  });
}
