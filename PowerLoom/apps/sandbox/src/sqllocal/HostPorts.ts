import type Docker from "dockerode";

// The loopback ports Docker has in use, and which of a range are free. Docker's own answer is the only source: a port a
// process outside Docker holds shows up as a refused start, which the caller answers with the next port.
export class HostPorts {
  constructor(private readonly docker: Docker) {}

  /** The ports from `first` to `last` that no container publishes or has bound, lowest first. */
  async free(first: number, last: number): Promise<number[]> {
    const taken = await this.taken();
    const range = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);

    return range.filter((port) => !taken.has(port));
  }

  async isTaken(port: number): Promise<boolean> {
    return (await this.taken()).has(port);
  }

  // The published ports of the running containers, and the ports a stopped container has bound, which it takes again when it
  // is started: its own or any other stack's, an instance's or not. Docker lists no ports for a stopped container, so each
  // is inspected.
  private async taken(): Promise<Set<number>> {
    const containers = await this.docker.listContainers({ all: true });
    const running = containers.filter((container) => container.State === "running");
    const stopped = containers.filter((container) => container.State !== "running");
    const published = running.flatMap((container) => (container.Ports ?? []).map((port) => port.PublicPort));
    const bound = (await Promise.all(stopped.map((container) => this.boundPortsOf(container.Id)))).flat();

    return new Set([...published, ...bound].filter((port) => Number.isInteger(port) && port > 0));
  }

  // A container removed between the list and this inspect (404) holds no port any more.
  private async boundPortsOf(id: string): Promise<number[]> {
    try {
      const inspected = await this.docker.getContainer(id).inspect();
      const bindings = Object.values(inspected.HostConfig?.PortBindings ?? {}).flat() as { HostPort?: string }[];

      return bindings.map((binding) => Number(binding.HostPort));
    } catch (error) {
      if ((error as { statusCode?: number } | null)?.statusCode === 404) {
        return [];
      }

      throw error;
    }
  }
}
