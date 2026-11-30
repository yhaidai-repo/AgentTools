import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { RegisterRow } from "../models/RegisterRow";
import type { VaultRegisterRows } from "../models/VaultRegisterRows";
import type { VaultRegisters } from "../models/VaultRegisters";
import { READABLE_REGISTER_KEYS, factRows, registerRows, wwwRows, type ReadableRegisterKey } from "../vaultPage/registerRows";
import { registerRowLines } from "../vaultPage/registerRowLines";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";
import { WWW_LOG_PATH, isOpenWww, projectFolders, readVaultRegisters } from "../vaultPage/vaultRegisters";
import { settledRecords, vaultReviewOptions } from "../vaultReview";
import { vaultInput } from "./inputs";

const ALL_REGISTERS = "all";
const MAX_RUN_ROWS = 200;

type GetVaultRegistersInput = {
  vault?: string;
  project?: string;
  kind?: ReadableRegisterKey | typeof ALL_REGISTERS;
  openOnly?: boolean;
  awaitingReview?: boolean;
  offset?: number;
  limit?: number;
};

const awaitingReviewInput = z.boolean().default(false).describe("Only the open known issues, open questions and What-went-wrong records the vault review has not decided within its review period (what it checks next); facts are left out, the review re-checks those when they are due");

// The Maintenance tab's registers: the vault's What-went-wrong log and every project's known issues and open questions,
// and the projects' facts, open records first, then the latest change first. A run's agent asks for one project's
// register, closed records too, before it reports or proposes a record, and reads it as lines; the vault review reads
// the whole vault's open records the same way and closes them with register_close.
export const getVaultRegistersAction: Action<GetVaultRegistersInput, VaultRegisterRows & { text?: string }> = {
  name: "vault.registers",
  effect: "read",
  description: "A docs vault's registers as the Vault page's Maintenance tab lists them: What-went-wrong records (www-log.md), each project's known issues (KI-nnn) and open questions (OQ-nnn), and each project's facts (FACT-nnn: short claims proven right, Current, Stale or Retired, with the date they are re-checked after), with id, title, status, project, date and workItems (creation/update PBI, task and chat references when recorded). Open records only unless openOnly is false (a fact is open until retired); kind picks one register. Check facts before relying on or proposing one.",
  input: z.object({
    vault: vaultInput,
    kind: z.enum([...READABLE_REGISTER_KEYS, ALL_REGISTERS]).default(ALL_REGISTERS).describe("One register (www, issues, questions, facts) or all"),
    openOnly: z.boolean().default(true).describe("Only open records (false lists resolved and fixed ones too)"),
    awaitingReview: awaitingReviewInput,
  }),
  inRun: {
    description: "List the open questions, known issues, What-went-wrong records or facts of one project, or of the whole vault when no project is named (id, title, status, the register note and its date), so you don't report or propose what is already recorded. The vault review lists with awaitingReview what it checks next and closes a record with register_close.",
    input: z.object({
      project: z.string().min(1).optional().describe("Project key, e.g. shop or crm; left out, every project's registers (and the What-went-wrong log with kind www or all)"),
      kind: z.enum([...READABLE_REGISTER_KEYS, ALL_REGISTERS]).default(ALL_REGISTERS).describe("One register (www, issues, questions, facts) or all"),
      openOnly: z.boolean().default(false).describe("Only open records; left out, the closed ones too"),
      awaitingReview: awaitingReviewInput,
      offset: z.number().int().min(0).default(0).describe("Skip this many records"),
      limit: z.number().int().min(1).max(MAX_RUN_ROWS).default(MAX_RUN_ROWS).describe(`Most records to answer (up to ${MAX_RUN_ROWS})`),
    }),
  },
  async run(context, input) {
    const vault = (input.vault ?? context.sessionVault)!;
    const root = await mountedVaultRoot(vault, context.db);

    if (!root.ok) {
      return root;
    }

    const project = await knownProject(root.value, input.project);

    if (!project.ok) {
      return project;
    }

    const registers = await askedRegisters(context, vault, root.value, input);

    return { ok: true, value: context.callingRun ? { ...registers, text: registerRowLines(registers, { offset: input.offset ?? 0, limit: input.limit ?? MAX_RUN_ROWS }) } : registers };
  },
};

// A project the vault doesn't have would read as a register without records.
async function knownProject(root: string, project: string | undefined): Promise<Outcome<void>> {
  if (project === undefined) {
    return { ok: true, value: undefined };
  }

  const projects = await projectFolders(root);

  return projects.includes(project) ? { ok: true, value: undefined } : { ok: false, error: `The vault has no project "${project}". Projects: ${projects.join(", ") || "none"}.` };
}

async function askedRegisters(context: ActionContext, vault: string, root: string, input: GetVaultRegistersInput): Promise<VaultRegisterRows> {
  const read = await readVaultRegisters(root, input.project);
  const registers = input.awaitingReview ? await awaitingReviewIn(context, vault, read) : read;
  const rows: VaultRegisterRows = { www: wwwRows(registers.www), issues: registerRows(registers.issues), questions: registerRows(registers.questions), facts: factRows(registers.facts) };

  return { www: asked(rows.www, "www", input), issues: asked(rows.issues, "issues", input), questions: asked(rows.questions, "questions", input), facts: asked(rows.facts, "facts", input) };
}

// The records the vault review checks: open, and not decided (kept) within its review period unless they changed since.
// The period is the running agent's own option, as the review's candidate lists use it.
async function awaitingReviewIn(context: ActionContext, vault: string, registers: VaultRegisters): Promise<VaultRegisters> {
  const options = vaultReviewOptions(context.callingRun?.agent.options ?? {});
  const isSettled = await settledRecords(context.db, vault, options);

  return {
    www: registers.www.filter((record) => isOpenWww(record) && !isSettled({ path: WWW_LOG_PATH, id: record.id, updated: record.updated || null })),
    issues: registers.issues.filter((record) => !record.resolved && !isSettled(record)),
    questions: registers.questions.filter((record) => !record.resolved && !isSettled(record)),
    facts: [],
  };
}

function asked(rows: RegisterRow[], key: ReadableRegisterKey, input: GetVaultRegistersInput): RegisterRow[] {
  if (input.kind !== undefined && input.kind !== ALL_REGISTERS && input.kind !== key) {
    return [];
  }

  return rows.filter((row) => isAsked(row, input));
}

function isAsked(row: RegisterRow, { openOnly = true, project }: GetVaultRegistersInput): boolean {
  return (!openOnly || row.isOpen) && (project === undefined || row.project === project);
}
