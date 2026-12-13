import { localItem } from "@powerloom/db";
import { getTableColumns, sql, type SQL } from "drizzle-orm";
import { factProposalSql } from "../facts/factProposalSql";
import { coordinatorHandOffSql } from "../flowHandOffSql";
import type { TaskListData } from "../models/TaskListData";

// The columns of a list row: everything but the texts (`body`, `resolution`), with `data` cut to the keys the list reads.
export function taskListColumns() {
  const { body, resolution, data, ...columns } = getTableColumns(localItem);

  return { ...columns, data: listData() };
}

// The flow markers (the node and round of a flow task), `forFlow`, which the Re-run rule reads (a task's data can hold guide packages), and `factProposal` and `coordinatorHandOff`, which the row's kind tag and its "for who" read.
function listData(): SQL<TaskListData> {
  return sql<TaskListData>`jsonb_strip_nulls(jsonb_build_object('flowNodeId', ${localItem.data} -> 'flowNodeId', 'flowRound', ${localItem.data} -> 'flowRound', 'forFlow', ${localItem.data} -> 'forFlow', 'factProposal', case when ${factProposalSql("local_item")} then true end, 'coordinatorHandOff', case when ${coordinatorHandOffSql("local_item")} then true end))`;
}
