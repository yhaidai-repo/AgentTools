import type { PowerLoomDb } from "@powerloom/db";
import { sql } from "drizzle-orm";
import type { StageRatioRow } from "../models/StageRatioRow";
import { RATIO_COLUMNS } from "./ratioFigures";

// Agent time per stage: the run hours of a PBI's tasks of that kind against the stage's agent hours in the latest
// estimate with stages recorded before the stage's first run. A stage counts once none of its tasks is left to do,
// since half-done work would read as faster than estimated. `design` is planning's former name.
export async function loadStageRatios(db: PowerLoomDb, vault: string): Promise<StageRatioRow[]> {
  const result = await db.execute<StageRatioRow & Record<string, unknown>>(sql`
    with task as (
      select i.id, i.pbi_id, i.status, case i.kind when 'design' then 'planning' else i.kind end as stage
      from local_item i
      join work_item w on w.ado_id = i.pbi_id
      where w.vault = ${vault}
    ), worked as (
      select t.pbi_id, t.stage, min(r.started_at) as first_run_at, sum(extract(epoch from r.ended_at - r.started_at))::float8 / 3600 as hours
      from task t
      left join agent_run r on r.item_id = t.id
      group by t.pbi_id, t.stage
      having bool_and(t.status in ('done', 'cancelled')) and bool_or(t.status = 'done') and count(r.ended_at) > 0
    ), compared as (
      select w.stage, w.hours / nullif(planned.hours, 0) as ratio
      from worked w
      cross join lateral (
        select e.stages from pbi_estimate e
        where e.pbi_id = w.pbi_id and e.stages is not null and e.created_at < w.first_run_at
        order by e.created_at desc, e.id desc
        limit 1
      ) latest
      cross join lateral (
        select (entry->>'agentHours')::float8 as hours from jsonb_array_elements(latest.stages) entry where entry->>'stage' = w.stage
      ) planned
    )
    select stage, ${RATIO_COLUMNS} from compared where ratio is not null group by stage`);

  return result.rows;
}
