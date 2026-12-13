import { sql, type SQL } from "drizzle-orm";

/**
 * Whether a row is a worker's hand-off question that the Coordinator decides, in SQL, for the rows of the table named `alias` in the query:
 * a question carrying `data.workerHandOff` (never recognised by its title) of an execution whose snapshot is orchestrated with approval auto,
 * unless a task of the execution is held because the Coordinator can't act on it (core's CoordinatorCaps): its "Waiting for you: <ids>. The
 * Coordinator was started…" hold names the item, or its execution-wide hold says everything open waits for the person. An ask flow's is the person's.
 */
export function coordinatorHandOffSql(alias: string): SQL {
  const table = sql.identifier(alias);

  return sql`(${table}.kind = 'question' and ${table}.data->'workerHandOff' is not null
    and exists (select 1 from flow_execution handoff_fe where handoff_fe.id = ${table}.flow_execution_id and handoff_fe.definition->>'kind' = 'orchestrated' and coalesce(handoff_fe.definition->>'approval', 'ask') = 'auto')
    and not exists (select 1 from local_item handoff_w, jsonb_array_elements_text(handoff_w.held_by) handoff_hold(reason)
      where handoff_w.flow_execution_id = ${table}.flow_execution_id
        and ((handoff_hold.reason like 'Waiting for you: %. The Coordinator was started%' and ${table}.id = any(string_to_array(substring(handoff_hold.reason from '^Waiting for you: ([^.]*)[.]'), ', ')))
          or handoff_hold.reason like 'The Coordinator was started % times for open items in this flow execution%')))`;
}
