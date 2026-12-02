import type { PhasePlan, PhasePlanTask, PlanContent } from "@powerloom/db";
import type { PlanReading } from "./models/PlanReading";
import type { PlanningFolder } from "./models/PlanningFolder";
import type { ReportedPlan } from "./models/ReportedPlan";
import { bullets, flaggedAssumptions, frontmatterField, frontmatterRequirements, taggedSection, threatRegister } from "./planFileSections";

const QUICK_PHASE = "quick";

const PLANNING_PREFIX = ".planning/";
const QUICK_FOLDER = /^quick\/(?!\.)[\w.-]+$/;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const TASK_BLOCK = /<task\b([^>]*)>([\s\S]*?)<\/task>/g;
const TASK_TYPE = /\btype="([^"]*)"/;
const TRUTHS_HEADING = /^(\s+)truths:\s*$/;

// One <task> of the plan's <tasks>: its type attribute and what is between the tags.
interface TaskBlock {
  type: string;
  body: string;
}

// A trivial or medium plan as GSD's quick planner (or the planning agent in its format) left it: `.planning/quick/<dir>/<id>-PLAN.md`.
// It is one plan of the phase "quick", so the rest of the plan pipeline reads it as it reads a large plan's phases.
export async function readQuickPlan(folder: PlanningFolder, reported: ReportedPlan): Promise<PlanReading> {
  const quickTask = quickTaskFolder(reported.mode?.quickTask ?? "");

  if (!quickTask) {
    return { ok: false, problem: "a trivial or medium plan names its quick task folder (write_plan quick_task: .planning/quick/<dir>)" };
  }

  const found = await findQuickPlan(folder, quickTask.slice(PLANNING_PREFIX.length));

  if (!found) {
    return { ok: false, problem: `${quickTask} has no <id>-PLAN.md yet: write the quick plan there first` };
  }

  return { ok: true, content: contentOf(found.text, found.id, reported), inspect: { quickTask, planFile: found.file } };
}

// A quick task folder as `.planning/quick/<dir>` (the `.planning/` and a trailing slash are optional in what the agent
// types), or null when it is anything else: no other folder of the worktree is ever read.
export function quickTaskFolder(value: string): string | null {
  const path = value.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const inside = path.startsWith(PLANNING_PREFIX) ? path.slice(PLANNING_PREFIX.length) : path;

  return QUICK_FOLDER.test(inside) ? `${PLANNING_PREFIX}${inside}` : null;
}

// GSD names the file after the task's id, which is a part of the folder's name (`260412-abc-fix-x` holds
// `260412-abc-PLAN.md`): the folder name's leading parts are tried, longest first.
async function findQuickPlan(folder: PlanningFolder, quickDir: string): Promise<{ id: string; file: string; text: string } | null> {
  const ids = idCandidates(quickDir.split("/").at(-1) ?? "");
  const files = ids.map((id) => `${quickDir}/${id}-PLAN.md`);
  const texts = await Promise.all(files.map((file) => folder.read(file)));
  const index = texts.findIndex((text) => text !== null);

  return index < 0 ? null : { id: ids[index], file: `${PLANNING_PREFIX}${files[index]}`, text: texts[index] as string };
}

function idCandidates(dirName: string): string[] {
  const parts = dirName.split("-");

  return parts.map((_, index) => parts.slice(0, parts.length - index).join("-"));
}

function contentOf(text: string, id: string, reported: ReportedPlan): PlanContent {
  return {
    summary: reported.summary,
    decisions: [],
    autoChoices: [],
    requirements: [],
    plans: [quickPlanOf(text, id)],
    checker: reported.checker,
    risks: threatRegister(text, id),
    assumptions: [...reported.assumptions, ...flaggedAssumptions(text)],
    mode: reported.mode,
  };
}

function quickPlanOf(text: string, id: string): PhasePlan {
  const blocks = taskBlocks(text);

  return {
    id,
    phase: QUICK_PHASE,
    wave: Number(frontmatterField(text, "wave")) || 1,
    objective: firstLine(taggedSection(text, "objective")),
    dependsOn: [],
    autonomous: frontmatterField(text, "autonomous") !== "false",
    requirements: frontmatterRequirements(text),
    tasks: blocks.flatMap(taskOf),
    tests: checksOf(text, blocks),
  };
}

function taskBlocks(text: string): TaskBlock[] {
  return [...taggedSection(text, "tasks").matchAll(TASK_BLOCK)].map((match) => ({ type: TASK_TYPE.exec(match[1])?.[1] ?? "auto", body: match[2] }));
}

// A checkpoint block has no name: it is not a task of the plan, the frontmatter's `autonomous: false` tells it exists.
function taskOf(block: TaskBlock): PhasePlanTask[] {
  const name = oneLine(taggedSection(block.body, "name"));

  return name ? [{ name, type: block.type, files: fileList(taggedSection(block.body, "files")), done: oneLine(taggedSection(block.body, "done")), status: "pending" }] : [];
}

// What proves the plan: its <verification> checks and the truths of must_haves; a plan with neither is proved by its tasks' verify steps.
function checksOf(text: string, blocks: TaskBlock[]): string[] {
  const checks = [...bullets(taggedSection(text, "verification")), ...mustHaveTruths(text)];

  return checks.length > 0 ? checks : blocks.map((block) => oneLine(taggedSection(block.body, "verify"))).filter(Boolean);
}

// The strings under `truths:` of the frontmatter's must_haves, up to the next key at the same or a lower indent.
function mustHaveTruths(text: string): string[] {
  const lines = (FRONTMATTER.exec(text)?.[1] ?? "").split(/\r?\n/);
  const start = lines.findIndex((line) => TRUTHS_HEADING.test(line));

  if (start < 0) {
    return [];
  }

  const indent = TRUTHS_HEADING.exec(lines[start])![1].length;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.trim() !== "" && line.length - line.trimStart().length <= indent);

  return bullets((end < 0 ? rest : rest.slice(0, end)).join("\n")).map((truth) => truth.replace(/^["']|["']$/g, ""));
}

function fileList(block: string): string[] {
  return block.split(/[,\r\n]/).map((file) => file.trim().replace(/^-\s+/, "").replace(/^`|`$/g, "")).filter(Boolean);
}

function firstLine(block: string): string {
  return block.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
}

function oneLine(block: string): string {
  return block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(" ");
}
