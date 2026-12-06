import type { PowerLoomDb } from "@powerloom/db";
import type { ParsedRef } from "../models/ParsedRef";
import type { ProjectRegisterRecord } from "../models/ProjectRegisterRecord";
import type { RefScope } from "../models/RefScope";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";
import { projectFolders, readRegister } from "../vaultPage/vaultRegisters";
import { readVaults } from "../vaults";

const FACTS_SUFFIX = "facts";

type FoundFact = { vault: string; fact: ProjectRegisterRecord };

// FACT-<n> (or <project>/FACT-<n>): a fact of a project's facts register in the docs vault. Ids are per project, so a bare
// FACT-<n> that two projects have answers with both, to be read by `<project>/FACT-<n>`; a caller with vaults reads theirs only,
// and the answer names the vault each fact is in.
export async function readFactRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef, scope: RefScope): Promise<string | null> {
  const vaults = scope.vaults ?? (await readVaults(db)).map((vault) => vault.name);
  const found = (await Promise.all(vaults.map((vault) => factsOfVault(db, vault, ref)))).flat();

  if (found.length === 0) {
    return null;
  }

  return found.length === 1 ? factText(found[0]) : ambiguousText(found);
}

async function factsOfVault(db: PowerLoomDb, vault: string, ref: ParsedRef): Promise<FoundFact[]> {
  const root = await mountedVaultRoot(vault, db);

  if (!root.ok) {
    return [];
  }

  const projects = ref.project ? [ref.project] : await projectFolders(root.value);
  const registers = await Promise.all(projects.map((project) => readRegister(root.value, project, FACTS_SUFFIX)));

  return registers.flat().filter((fact) => Number(fact.id.slice("FACT-".length)) === Number(ref.id)).map((fact) => ({ vault, fact }));
}

function factText({ vault, fact }: FoundFact): string {
  const lines = [
    `# ${fact.id} (${fact.project}): ${fact.title}`,
    `Status: ${fact.status || "unknown"}${fact.recheckAfter ? ` · Re-check after ${fact.recheckAfter}` : ""} · Created ${fact.created ?? "?"} · Updated ${fact.updated ?? "?"}`,
    fact.checkedIn ? `Checked in: ${fact.checkedIn}` : "",
    fact.staleBecause ? `Stale because: ${fact.staleBecause}` : "",
    `Register: ${vault}/${fact.path}`,
  ];

  return lines.filter(Boolean).join("\n");
}

function ambiguousText(found: FoundFact[]): string {
  const lines = found.map(({ vault, fact }) => `- ${fact.project}/${fact.id} (${vault}, ${fact.status || "unknown"}): ${fact.title}`);

  return [`${found[0].fact.id} is in more than one project; read one with its project, e.g. ${found[0].fact.project}/${found[0].fact.id}:`, ...lines].join("\n");
}
