import { ITEM_TEXT_LIMITS, MAX_PBI_SKILLS, enabledRepos, optionalAnswerForm, pbiSkillProblems, questionTextProblems } from "@powerloom/core";
import { relevantPageProblems, relevantPagesInput } from "../relevantPages";
import type { PowerLoomDb } from "@powerloom/db";
import { checkedForm } from "../forms/checkedForm";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { DuplicateGuard } from "../DuplicateGuard";
import type { RefinementDraft } from "./models/RefinementDraft";

// Pipeline tools of the refinement agent. They only fill the draft; nothing is written until the run succeeds.
// `availableSkills`: the skills it may recommend for the PBI (what list_skills shows).
// list_repos, which write_refinement's repos come from, is one of the shared tools every agent has.
export function createRefinementTools(draft: RefinementDraft, pbiMessage: string, availableSkills: string[], guard: DuplicateGuard): ToolDefinition<any>[] {
  return [getPbiTool(pbiMessage), writeRefinementTool(draft, availableSkills), createResearchTaskTool(draft, guard), createQuestionTool(draft, guard)];
}

function getPbiTool(pbiMessage: string) {
  return defineTool({
    name: "get_pbi",
    annotations: { readOnly: true },
    description: "Re-read the PBI note and its Azure DevOps fields (the same content as the first message).",
    input: {},
    handler: async () => ({ text: pbiMessage }),
  });
}

// Where a catalog repo lives; `adoProject` holds a GitHub repo's owner.
const REPO_ORIGINS: Record<"ado" | "local" | "github", (project: string) => string> = {
  ado: (project) => `project ${project}`,
  local: () => "local",
  github: (owner) => `GitHub ${owner}`,
};

export function listReposTool(db: PowerLoomDb, vault: string) {
  return defineTool({
    name: "list_repos",
    annotations: { readOnly: true },
    description: "List the code repositories configured for this vault: name, where it lives (Azure DevOps project, GitHub owner, or local), summary.",
    input: {},
    handler: async () => {
      const rows = await enabledRepos(db, vault);
      const lines = rows.map((row) => `- ${row.name} (${REPO_ORIGINS[row.kind](row.adoProject)})${row.summary ? `: ${row.summary}` : ""}`);

      return { text: lines.join("\n") || "No repositories known." };
    },
  });
}

function writeRefinementTool(draft: RefinementDraft, availableSkills: string[]) {
  return defineTool({
    name: "write_refinement",
    annotations: { readOnly: false },
    description: "Save or replace the refinement of the PBI: another call replaces the earlier one. The estimate goes to record_estimate: the run isn't complete without it.",
    input: {
      summary: z.string().min(1).describe("2-4 plain sentences: what the PBI asks for and why"),
      scope_in: z.array(z.string()).describe("What is in scope"),
      scope_out: z.array(z.string()).describe("What is explicitly out of scope"),
      ac_gaps: z.array(z.object({ gap: z.string(), suggestion: z.string() })).describe("Missing, ambiguous or untestable acceptance criteria, each with a suggested wording"),
      dependencies: z.array(z.string()).describe("Systems, events, data or other PBIs this depends on"),
      repos: z.array(z.object({ name: z.string(), reason: z.string() })).describe("Repos from list_repos the work likely touches"),
      assumptions: z.array(z.string()).describe("Assumptions you made"),
      relevant_docs: z.array(z.object({ path: z.string(), why: z.string() })).describe("Docs (paths as the docs tools show them) research and design should read, and why"),
      skills: z.array(z.object({ name: z.string(), reason: z.string() })).default([]).describe(`Up to ${MAX_PBI_SKILLS} skills from list_skills that help the later agents on this PBI, each with why; none is fine`),
      relevant_pages: relevantPagesInput,
    },
    handler: async (input) => {
      const problems = [...pbiSkillProblems(input.skills.map((skill) => skill.name), availableSkills), ...relevantPageProblems(input.relevant_pages)];

      if (problems.length > 0) {
        return { text: `Not saved, fix and retry: ${problems.join("; ")}.`, isError: true };
      }

      draft.refinement = {
        summary: input.summary,
        scopeIn: input.scope_in,
        scopeOut: input.scope_out,
        acGaps: input.ac_gaps,
        dependencies: input.dependencies,
        repos: input.repos,
        assumptions: input.assumptions,
        relevantDocs: input.relevant_docs,
        skills: input.skills,
      };
      draft.pages = input.relevant_pages;

      return { text: "Refinement saved." };
    },
    replayOnResume: true,
  });
}

function createResearchTaskTool(draft: RefinementDraft, guard: DuplicateGuard) {
  return defineTool({
    name: "create_research_task",
    annotations: { readOnly: false },
    description: "Create a research task for an unknown that reading code or docs can answer. One question per task.",
    input: {
      title: z.string().min(1),
      question: z.string().min(1).describe("The single question to answer"),
      goal: z.string().min(1).describe("Why the answer matters for the implementation plan"),
    },
    handler: async (input) => {
      const duplicate = guard.check("research", input.question);

      if (duplicate) {
        return { text: duplicate, isError: true };
      }

      draft.researchTasks.push(input);
      guard.remember("research", `research task ${draft.researchTasks.length}`, input.question);

      return { text: `Research task ${draft.researchTasks.length} noted.` };
    },
    replayOnResume: true,
  });
}

function createQuestionTool(draft: RefinementDraft, guard: DuplicateGuard) {
  return defineTool({
    name: "create_question",
    annotations: { readOnly: false },
    description: `Ask a person something only a person can answer: a business rule, a trade-off, a missing spec. A question is short and has a fixed shape: the question (1-2 sentences, at most ${ITEM_TEXT_LIMITS.question} characters), why it matters (1-2 sentences, at most ${ITEM_TEXT_LIMITS.why}) and short options (at most ${ITEM_TEXT_LIMITS.option} characters each) with the recommended one named. Over a limit it is refused with the field to shorten.`,
    input: {
      question: z.string().min(1).describe(`The question, 1-2 sentences, at most ${ITEM_TEXT_LIMITS.question} characters`),
      why: z.string().min(1).describe(`Why the answer matters, 1-2 sentences, at most ${ITEM_TEXT_LIMITS.why} characters`),
      options: z.array(z.string()).describe(`Possible answers, if you can name them, each at most ${ITEM_TEXT_LIMITS.option} characters`),
      recommended: z.string().nullable().default(null).describe("The option you recommend, copied exactly from options; null when you have no preference"),
      form: optionalAnswerForm,
    },
    handler: async (input) => {
      const form = checkedForm(input.form);
      const duplicate = guard.check("question", input.question);
      const tooLong = questionTextProblems(input);

      if (tooLong.length > 0) {
        return { text: `Not noted, shorten and call create_question again:\n- ${tooLong.join("\n- ")}`, isError: true };
      }

      if (!form.ok) {
        return { text: `Not noted: ${form.error}`, isError: true };
      }

      if (duplicate) {
        return { text: duplicate, isError: true };
      }

      draft.questions.push({ question: input.question, why: input.why, options: input.options, recommended: input.recommended, form: form.value });
      guard.remember("question", `question ${draft.questions.length}`, input.question);

      return { text: `Question ${draft.questions.length} noted.` };
    },
    replayOnResume: true,
  });
}
