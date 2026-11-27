import { reportedEffort } from "@powerloom/core";
import { sql } from "drizzle-orm";
import type { PbiEstimate } from "@/models/PbiEstimate";
import { getDb } from "./db";

// The vault's PBIs with reported effort, newest report first, with the Original Estimate and the latest agent estimate
// (user request 2026-10-16: original estimate against the user's effort; user decision 2026-10-18: the latest estimate
// from any agent).
export async function loadPbiEstimates(limit: number, vault: string): Promise<PbiEstimate[]> {
  const result = await getDb().execute<Omit<PbiEstimate, "reportedAt"> & { reportedAt: string }>(sql`
    with original as (
      select distinct on (ado_id) ado_id, effort from sprint_snapshot where effort is not null order by ado_id, taken_on desc
    ), estimated as (
      select distinct on (pbi_id) pbi_id, human_hours, agent_hours, agent from pbi_estimate order by pbi_id, created_at desc, id desc
    )
    select f.pbi_id as "pbiId", w.title, o.effort::float as "originalHours", e.human_hours::float as "humanHours",
      e.agent_hours::float as "agentHours", e.agent as "estimatedBy", f.hours as "actualHours", f.reported_at as "reportedAt"
    from ${reportedEffort(vault)} f
    join work_item w on w.ado_id = f.pbi_id
    left join original o on o.ado_id = f.pbi_id
    left join estimated e on e.pbi_id = f.pbi_id
    where w.vault = ${vault}
    order by f.reported_at desc
    limit ${limit}`);

  // Raw SQL hands timestamps over as text.
  return result.rows.map((row) => ({ ...row, reportedAt: new Date(row.reportedAt) }));
}
