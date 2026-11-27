import { z } from "zod";
import type { Action } from "../models/Action";
import type { Outcome } from "../models/Outcome";
import type { RegisterRow } from "../models/RegisterRow";
import type { VaultRegisterRows } from "../models/VaultRegisterRows";
import { READABLE_REGISTER_KEYS, factRows, registerRows, wwwRows, type ReadableRegisterKey } from "../vaultPage/registerRows";
import { registerRowLines } from "../vaultPage/registerRowLines";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";
import { projectFolders, readVaultRegisters } from "../vaultPage/vaultRegisters";
import { vaultInput } from "./inputs";

const ALL_REGISTERS = "all";

type GetVaultRegistersInput = { vault?: string; project?: string; kind: ReadableRegisterKey | typeof ALL_REGISTERS; openOnly: boolean };

// The Maintenance tab's registers: the vault's What-went-wrong log and every project's known issues and open questions,
// and the projects' facts, open records first, then the latest change first. A run's agent asks for one project's
// register, closed records too, before it reports or proposes a record, and reads it as lines.
export const getVaultRegistersAction: Action<GetVaultRegistersInput, VaultRegisterRows & { text?: string }> = {
  name: "vault.registers",
  effect: "read",
  description: "A docs vault's registers as the Vault page's Maintenance tab lists them: What-went-wrong records (www-log.md), each project's known issues (KI-nnn) and open questions (OQ-nnn), and each project's facts (FACT-nnn: short claims proven right, Current, Stale or Retired, with the date they are re-checked after), with id, title, status, project, date and workItems (creation/update PBI, task and chat references when recorded). Open records only unless openOnly is false (a fact is open until retired); kind picks one register. Check facts before relying on or proposing one.",
  input: z.object({
    vault: vaultInput,
    kind: z.enum([...READABLE_REGISTER_KEYS, ALL_REGISTERS]).default(ALL_REGISTERS).describe("One register (www, issues, questions, facts) or all"),
    openOnly: z.boolean().default(true).describe("Only open records (false lists resolved and fixed ones too)"),
  }),
  inRun: {
    description: "List a project's open questions, known issues or facts (id, title, status), so you don't report or propose what is already recorded.",
    input: z.object({
      project: z.string().min(1).describe("Project key, e.g. shop or crm"),
      kind: z.enum(["questions", "issues", "facts"]),
      openOnly: z.boolean().default(false).describe("Only open records; left out, the closed ones too"),
    }),
  },
  async run(context, input) {
    const root = await mountedVaultRoot((input.vault ?? context.sessionVault)!, context.db);

    if (!root.ok) {
      return root;
    }

    const project = await knownProject(root.value, input.project);

    if (!project.ok) {
      return project;
    }

    const registers = await askedRegisters(root.value, input);

    return { ok: true, value: context.callingRun ? { ...registers, text: registerRowLines(registers) } : registers };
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

async function askedRegisters(root: string, input: GetVaultRegistersInput): Promise<VaultRegisterRows> {
  const registers = await readVaultRegisters(root, input.project);
  const rows: VaultRegisterRows = { www: wwwRows(registers.www), issues: registerRows(registers.issues), questions: registerRows(registers.questions), facts: factRows(registers.facts) };

  return { www: asked(rows.www, "www", input), issues: asked(rows.issues, "issues", input), questions: asked(rows.questions, "questions", input), facts: asked(rows.facts, "facts", input) };
}

function asked(rows: RegisterRow[], key: ReadableRegisterKey, input: GetVaultRegistersInput): RegisterRow[] {
  if (input.kind !== ALL_REGISTERS && input.kind !== key) {
    return [];
  }

  return rows.filter((row) => isAsked(row, input));
}

function isAsked(row: RegisterRow, { openOnly, project }: GetVaultRegistersInput): boolean {
  return (!openOnly || row.isOpen) && (project === undefined || row.project === project);
}
