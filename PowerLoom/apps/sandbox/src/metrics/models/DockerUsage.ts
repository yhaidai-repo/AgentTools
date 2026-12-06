/** One container's memory in use and its CPU time so far, from a Docker stats answer. */
export interface DockerUsage {
  memoryBytes: number;
  cpuNanos: number;
}
