import type { PowerLoomDb } from "@powerloom/db";
import { sql } from "drizzle-orm";
import type { RatioRow } from "../models/RatioRow";
import { RATIO_COLUMNS } from "./ratioFigures";
import { reportedEffort } from "./reportedEffort";

// The user's own time: the hours they reported against the user total of the latest estimate recorded before the work
// started. Work with a PBI is estimated in pbi_estimate, work without one in task_estimate under its task.
export async function loadUserRatios(db: PowerLoomDb, vault: string): Promise<RatioRow> {
  const result = await db.execute<RatioRow & Record<string, unknown>>(sql`
    with compared as (
      select effort.hours / nullif(latest.user_hours, 0) as ratio
      from ${reportedEffort(vault)} effort
      cross join lateral (
        select estimate.user_hours::float8 as user_hours
        from (
          select user_hours, created_at, id from pbi_estimate where pbi_id = effort.pbi_id
          union all
          select user_hours, created_at, id from task_estimate where task_id = effort.task_id
        ) estimate
        where estimate.user_hours is not null and estimate.created_at < effort.work_started_at
        order by estimate.created_at desc, estimate.id desc
        limit 1
      ) latest
    )
    select ${RATIO_COLUMNS} from compared where ratio is not null`);

  return result.rows[0];
}
