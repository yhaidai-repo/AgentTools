export function canRefresh(isVisible: boolean, isPending: boolean): boolean {
  return isVisible && !isPending;
}
