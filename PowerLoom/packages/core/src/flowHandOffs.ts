/** Whether the item is a worker's hand-off question that the flow's Coordinator decides, not the person: only the item's flag says so (coordinatorHandOffSql reads it with the execution), as its data alone can't tell an auto flow from an ask one. */
export function isCoordinatorHandOff(item: { isCoordinatorHandOff?: boolean }): boolean {
  return item.isCoordinatorHandOff === true;
}
