/** Where a frame's pager stands: the shown execution's place in the flow's list (0 is the newest) and the list's length. */
export interface ExecutionPage {
  index: number;
  total: number;
}
