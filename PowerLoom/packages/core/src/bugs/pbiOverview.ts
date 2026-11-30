import { workItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { workItemUrl } from "../adoLinks";
import type { PbiOverview } from "../models/PbiOverview";
import { pbiRepoNames } from "../pbiRepos";
import { readActiveAdoSettings } from "../vaultIntegrations";
import { readBug } from "./bugRecords";
import { readChildItems } from "./childItems";

// What `pbi.get` answers: the PBI, where it sits (parent, children, bug record) and what its agents work with.
export async function readPbiOverview(db: PowerLoomDb, adoId: number): Promise<PbiOverview | null> {
  const parentItem = alias(workItem, "parent");
  const [found] = await db
    .select({ row: workItem, parent: { adoId: parentItem.adoId, title: parentItem.title } })
    .from(workItem)
    .leftJoin(parentItem, eq(parentItem.adoId, workItem.parentId))
    .where(eq(workItem.adoId, adoId));

  if (!found) {
    return null;
  }

  const { row, parent } = found;

  return {
    adoId: row.adoId,
    title: row.title,
    type: row.type,
    source: row.source,
    vault: row.vault,
    adoState: row.adoState,
    pipelineStatus: row.pipelineStatus,
    adoUrl: workItemUrl(await readActiveAdoSettings(db, row.vault), row),
    notePath: row.vaultPath,
    descriptionMd: row.descriptionMd,
    acceptanceCriteriaMd: row.acceptanceCriteriaMd,
    workBranch: row.workBranch,
    branchType: row.branchType,
    parent: parent ? { adoId: parent.adoId, title: parent.title } : null,
    children: await readChildItems(db, row.adoId),
    bug: await readBug(db, row.adoId),
    repos: await pbiRepoNames(db, row.adoId),
    skills: row.skills.map((skill) => skill.name),
  };
}
