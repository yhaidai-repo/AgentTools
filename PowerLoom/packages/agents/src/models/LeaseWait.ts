export interface LeaseWait {
  /** How long to wait for the holder to end before refusing; 0 refuses at once. */
  waitMs?: number;
  /** The run's stop: a stopped run gives up waiting. */
  signal?: AbortSignal;
}
