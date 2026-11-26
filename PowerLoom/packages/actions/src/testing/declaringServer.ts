import type { StubRun } from "./models/StubRun";

// A run that declares a server on this machine as its host, which only a test may do.
export function declaringServer(host: string, input: unknown = {}): StubRun {
  return { declares: { hosts: [host] }, localHosts: [host], input };
}
