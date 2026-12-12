import { agentRun, localItem } from "@powerloom/db";
import { getTableColumns } from "drizzle-orm";
import { coordinatorHandOffSql } from "../flowHandOffSql";

const { input: _input, ...RUN_COLUMNS } = getTableColumns(agentRun);
const { body: _body, ...ITEM_COLUMNS } = getTableColumns(localItem);

// Runs and items for lists: a run's input and an item's body are long and read on their own pages. An item also says whether the flow's Coordinator decides it (coordinatorHandOffSql).
export const RUN_ROW_COLUMNS = RUN_COLUMNS;
export const ITEM_ROW_COLUMNS = { ...ITEM_COLUMNS, isCoordinatorHandOff: coordinatorHandOffSql("local_item").mapWith(Boolean) };
