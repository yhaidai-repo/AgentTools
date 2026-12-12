import { agentRun, localItem } from "@powerloom/db";
import { getTableColumns } from "drizzle-orm";

const { input: _input, ...RUN_COLUMNS } = getTableColumns(agentRun);
const { body: _body, ...ITEM_COLUMNS } = getTableColumns(localItem);

// Runs and items for lists: a run's input and an item's body are long and read on their own pages.
export const RUN_ROW_COLUMNS = RUN_COLUMNS;
export const ITEM_ROW_COLUMNS = ITEM_COLUMNS;
