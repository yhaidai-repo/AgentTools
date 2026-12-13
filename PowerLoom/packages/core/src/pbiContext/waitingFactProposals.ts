import type { PowerLoomDb } from "@powerloom/db";
import { sql } from "drizzle-orm";
import { factProposalSql } from "../facts/factProposalSql";
import type { WaitingFactProposal } from "../models/WaitingFactProposal";

export const WAITING_PER_PROJECT = 3;
export const WAITING_IN_ALL = 12;
const CLAIM_MAX = 120;

const WAITING_HEADER = "Waiting for the user: do not propose these again; a close match to one is refused and answers with its id.";

// The newest proposals the vault's users have not answered, at most 3 of each project and 12 in all, picked by the database.
export async function loadWaitingProposals(db: PowerLoomDb, vault: string): Promise<WaitingFactProposal[]> {
  const result = await db.execute<WaitingFactProposal & Record<string, unknown>>(sql`
    select id, project, kind, claim from (
      select id, created_at, data->'fact'->>'project' as project, coalesce(data->'fact'->>'kind', 'fact') as kind, data->'fact'->>'claim' as claim,
        row_number() over (partition by data->'fact'->>'project' order by created_at desc) as place
      from local_item
      where vault = ${vault} and status = 'open' and ${factProposalSql("local_item")}) waiting
    where place <= ${WAITING_PER_PROJECT}
    order by created_at desc
    limit ${WAITING_IN_ALL}`);

  return result.rows;
}

export function waitingProposalLines(waiting: WaitingFactProposal[]): string[] {
  if (waiting.length === 0) {
    return [];
  }

  return [WAITING_HEADER, ...waiting.map(waitingLine)];
}

function waitingLine({ id, project, kind, claim }: WaitingFactProposal): string {
  return `- ${id} (${project}, ${kind}): ${clipped(claim)}`;
}

function clipped(claim: string): string {
  return claim.length <= CLAIM_MAX ? claim : `${claim.slice(0, CLAIM_MAX - 3)}...`;
}
