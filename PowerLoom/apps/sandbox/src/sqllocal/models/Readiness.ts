// How long to wait for SQL Server to accept connections: `attempts` probes, `pauseMs` apart.
export interface Readiness {
  attempts: number;
  pauseMs: number;
}
