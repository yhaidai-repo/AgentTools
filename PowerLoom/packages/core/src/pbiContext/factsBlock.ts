import { vaultRootOf } from "../vaultPage/vaultRoot";
import { projectFolders, readRegister } from "../vaultPage/vaultRegisters";

const FACTS_SUFFIX = "facts";

type ProjectFacts = { project: string; current: number; stale: number };

// Where the PBI's vault keeps its projects' facts, not the facts: a short pointer by project (agents read the register with
// read_doc or one fact with read_ref; chats use vault_registers and ref.read). Left out when the vault isn't mounted or no
// project has a fact yet, so a PBI without facts costs nothing.
export async function factsBlock(vault: string): Promise<string> {
  const root = vaultRootOf(vault);

  if (!root) {
    return "";
  }

  const projects = await projectsWithFacts(root);

  if (projects.length === 0) {
    return "";
  }

  return [
    "<project-facts>",
    "Facts are short claims proven right, kept per project. Use a Current fact as trusted knowledge; a Stale one is in doubt. They are not listed here: read a project's register (agents: read_doc; chats: vault_registers with kind facts) or one fact by its ref (read_ref, e.g. shop/FACT-12). Propose a new one with fact_propose; only the user confirms it.",
    ...projects.map(projectLine),
    "</project-facts>",
  ].join("\n");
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
