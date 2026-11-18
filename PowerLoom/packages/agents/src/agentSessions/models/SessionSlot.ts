// One parallel-run slot an agent session holds while its worker runs; released when the sub-run ends, however it ends.
export interface SessionSlot {
  release(): void;
}
