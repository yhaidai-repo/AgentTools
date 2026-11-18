import type { TaskBlocks } from "./TaskBlocks";
import type { TaskEntryPage } from "./TaskEntryPage";

// One page of the Tasks list: its blocks and tasks, and what the pager and pills need.
export interface TaskBlocksPage {
  blocks: TaskBlocks;
  page: TaskEntryPage;
}
