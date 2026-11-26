// How long a Cancel waits for a stopped run to end its task: that many status reads, with the pause between two.
export interface RunEndWait {
  reads: number;
  intervalMs: number;
}
