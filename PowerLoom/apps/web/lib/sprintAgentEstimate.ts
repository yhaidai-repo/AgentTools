import { sql } from "drizzle-orm";
import type { AgentEstimate } from "@/models/AgentEstimate";
import { getDb } from "./db";

// The agents' estimate of a sprint's work (user requests 2026-10-18), split into human and agent time: the latest
// estimate of each of the vault's PBIs on the sprint's last snapshot day. Null when no PBI has one.
export async function loadSprintAgentEstimate(iterationPath: string, lastDay: string, vault: string): Promise<AgentEstimate> {
  const result = await getDb().execute<AgentEstimate & Record<string, unknown>>(sql`
    with estimated as (
      select distinct on (pbi_id) pbi_id, human_hours, agent_hours from pbi_estimate order by pbi_id, created_at desc, id desc
    )
    select sum(e.human_hours)::float as "humanHours", sum(e.agent_hours)::float as "agentHours"
    from sprint_snapshot s
    join work_item w on w.ado_id = s.ado_id
    left join estimated e on e.pbi_id = s.ado_id
    where s.iteration_path = ${iterationPath} and s.taken_on = ${lastDay}::date and w.vault = ${vault}`);

  return result.rows[0] ?? { humanHours: null, agentHours: null };
}
