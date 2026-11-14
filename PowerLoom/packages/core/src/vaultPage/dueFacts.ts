import type { DueFacts } from "../models/DueFacts";
import type { ProjectRegisterRecord } from "../models/ProjectRegisterRecord";
import { projectFolders, readRegister } from "./vaultRegisters";

const FACTS_SUFFIX = "facts";
const CURRENT_STATUS = "current";

// The facts the vault review re-checks (stage 2): only those past their `Re-check after` date, the most overdue first, at
// most `limit` per call, so a large register is spread over several runs. Every other fact is skipped, which is the
// point of the re-check period: it saves the review's cost. A Stale fact waits for the user and a Retired one is gone,
// so neither is due. A Current fact whose line carries no date was never dated (written by hand): it is due. `skip` drops
// facts before the cap (the review's own: a fact it could not check stays out of its list for a while, so it does not
// hold the front of the queue).
export async function readDueFacts(root: string, today: string, limit: number, skip: (fact: ProjectRegisterRecord) => boolean = () => false): Promise<DueFacts> {
  const projects = await projectFolders(root);
  const registers = await Promise.all(projects.map((project) => readRegister(root, project, FACTS_SUFFIX)));
  const due = registers.flat().filter((fact) => isDue(fact, today) && !skip(fact)).sort(mostOverdueFirst);

  return { facts: due.slice(0, limit), totalDue: due.length };
}

export function isDue(fact: ProjectRegisterRecord, today: string): boolean {
  if (fact.resolved || fact.status.toLowerCase() !== CURRENT_STATUS) {
    return false;
  }

  return fact.recheckAfter === undefined || fact.recheckAfter < today;
}

function mostOverdueFirst(a: ProjectRegisterRecord, b: ProjectRegisterRecord): number {
  return (a.recheckAfter ?? "").localeCompare(b.recheckAfter ?? "") || a.path.localeCompare(b.path) || a.id.localeCompare(b.id);
}
