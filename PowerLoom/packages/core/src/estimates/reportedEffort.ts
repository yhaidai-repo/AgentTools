import { sql, type SQL } from "drizzle-orm";

// The user's own hours per piece of a vault's work, as a subquery: pbi_id (or task_id for work without a PBI), hours,
// work_started_at (an estimate recorded later was not made ahead of the work) and reported_at.
// A PBI's hours are the sum of its answered time questions, since each flow execution asks about its own part. A PBI
// from before those questions has the effort of its latest Finish.
export function reportedEffort(vault: string): SQL {
  return sql`(
    with answer as (
      select (i.data->'timeSpent'->>'pbiId')::int as pbi_id,
        case when i.data->'timeSpent'->>'pbiId' is null then i.data->'timeSpent'->>'taskId' end as task_id,
        (i.data->'answer'->'values'->>'hours')::float8 as hours,
        coalesce(x.started_at, (select min(r.started_at) from agent_run r where r.item_id = i.data->'timeSpent'->>'taskId')) as work_started_at,
        i.closed_at as reported_at
      from local_item i
      left join flow_execution x on x.id = i.data->'timeSpent'->>'executionId'
      where i.vault = ${vault} and i.data->'timeSpent' is not null and jsonb_typeof(i.data->'answer'->'values'->'hours') = 'number'
    ), answered as (
      select pbi_id, task_id, sum(hours) as hours, min(work_started_at) as work_started_at, max(reported_at) as reported_at
      from answer where hours >= 0 group by pbi_id, task_id
    ), finish as (
      select distinct on (f.pbi_id) f.pbi_id, f.effort_hours::float8 as hours, f.created_at
      from pbi_feedback f
      join work_item w on w.ado_id = f.pbi_id
      where w.vault = ${vault}
      order by f.pbi_id, f.created_at desc, f.id desc
    )
    select pbi_id, task_id, hours, work_started_at, reported_at from answered
    union all
    select f.pbi_id, null, f.hours,
      least(f.created_at, (select min(x.started_at) from flow_execution x where coalesce(x.target_pbi_id, x.pbi_id) = f.pbi_id)),
      f.created_at
    from finish f
    where not exists (select 1 from answered a where a.pbi_id = f.pbi_id)
  )`;
}
