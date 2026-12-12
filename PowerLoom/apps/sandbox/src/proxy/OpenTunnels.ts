import type { Socket } from "node:net";

// The clients of the tunnels in progress: an http server's closeAllConnections does not reach a socket that CONNECT took over.
export class OpenTunnels {
  private readonly clients = new Set<Socket>();

  add(client: Socket): void {
    this.clients.add(client);
    client.once("close", () => this.clients.delete(client));
  }

  destroyAll(): void {
    this.clients.forEach((client) => client.destroy());
  }
}
