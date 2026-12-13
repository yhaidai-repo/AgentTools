import type { PowerLoomDb } from "@powerloom/db";
import { vaultRootOf } from "../vaultPage/vaultRoot";
import { projectFolders, readRegister } from "../vaultPage/vaultRegisters";
import { loadWaitingProposals, waitingProposalLines } from "./waitingFactProposals";

const FACTS_SUFFIX = "facts";

type ProjectFacts = { project: string; current: number; stale: number };

// Where the PBI's vault keeps its projects' facts, not the facts: a short pointer by project (agents read the register with
// read_doc or one fact with ref_read; chats use vault_registers and ref_read), then the proposals still waiting for the user (a
// run that proposes one of them again is refused). Left out when the vault isn't mounted or has no fact and no waiting proposal,
// so a PBI without them costs nothing.
export async function factsBlock(db: PowerLoomDb, vault: string): Promise<string> {
  const projects = await projectsOfVault(vault);
  const waiting = await loadWaitingProposals(db, vault);

  if (projects.length === 0 && waiting.length === 0) {
    return "";
  }

  return [
    "<project-facts>",
    "Facts are short claims proven right, kept per project. Use a Current fact as trusted knowledge; a Stale one is in doubt. They are not listed here: read a project's register (agents: read_doc; chats: vault_registers with kind facts) or one fact by its ref (ref_read, e.g. shop/FACT-12). Propose a new one with fact_propose; only the user confirms it.",
    ...projects.map(projectLine),
    ...waitingProposalLines(waiting),
    "</project-facts>",
  ].join("\n");
}

async function projectsOfVault(vault: string): Promise<ProjectFacts[]> {
  const root = vaultRootOf(vault);

  return root ? projectsWithFacts(root) : [];
}

async function projectsWithFacts(root: string): Promise<ProjectFacts[]> {
  const projects = await projectFolders(root);
  const registers = await Promise.all(projects.map(async (project) => ({ project, facts: (await readRegister(root, project, FACTS_SUFFIX)).filter((fact) => !fact.resolved) })));

  return registers
    .filter((register) => register.facts.length > 0)
    .map(({ project, facts }) => ({ project, current: facts.filter((fact) => fact.status.toLowerCase() === "current").length, stale: facts.filter((fact) => fact.status.toLowerCase() === "stale").length }));
}

function projectLine({ project, current, stale }: ProjectFacts): string {
  const counts = [`${current} current`, ...(stale > 0 ? [`${stale} stale`] : [])];

  return `- ${project}: ${project}/${project}-facts.md (${counts.join(", ")})`;
}
