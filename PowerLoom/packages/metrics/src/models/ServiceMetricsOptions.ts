export interface ServiceMetricsOptions {
  /** "requests": the calls in progress (the highest count in each minute); a function: its count at each minute's end (runs in progress). */
  inProgress?: "requests" | (() => number);
  /** false: memory and CPU only, for a service whose requests last as long as the work they start (a command's run). */
  timesRequests?: boolean;
  env?: NodeJS.ProcessEnv;
}
