import type { AzureMcpAnswer, AzureMcpTool, AzureToolServer } from "@powerloom/azure";

// A started Azure MCP process holds about 164 MB, so it runs only while Azure tools are used: it stops after this long
// without a call and starts again on the next one.
export const AZURE_IDLE_STOP_MS = 10 * 60 * 1000;

// One vault's shared Azure server that keeps its tool list while the process behind it is stopped, so a chat lists the
// Azure tools at once and only a call waits for a start. Callers that arrive during a start share it; a start that
// fails answers that call as a failed call, and the next call tries again.
export class OnDemandAzureServer implements AzureToolServer {
  private readonly toolList: AzureMcpTool[];
  private process: AzureToolServer | null;
  private starting: Promise<AzureToolServer> | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private activeCalls = 0;
  private closed = false;

  constructor(
    first: AzureToolServer,
    private readonly start: () => Promise<AzureToolServer>,
    private readonly idleMs: number = AZURE_IDLE_STOP_MS,
  ) {
    this.toolList = first.tools();
    this.process = first;
    this.armIdleTimer();
  }

  tools(): AzureMcpTool[] {
    return this.toolList;
  }

  async call(name: string, args: Record<string, unknown>): Promise<AzureMcpAnswer> {
    if (this.closed) {
      return failedCall("the server was replaced or stopped");
    }

    this.activeCalls += 1;
    this.clearIdleTimer();

    try {
      return await this.callRunning(name, args);
    } catch (error) {
      return failedCall((error as Error).message);
    } finally {
      this.activeCalls -= 1;
      this.armIdleTimer();
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    this.clearIdleTimer();
    await this.stopProcess();
  }

  private async callRunning(name: string, args: Record<string, unknown>): Promise<AzureMcpAnswer> {
    const server = await this.running();

    return server.call(name, args);
  }

  private running(): Promise<AzureToolServer> {
    if (this.process) {
      return Promise.resolve(this.process);
    }

    return (this.starting ??= this.startProcess());
  }

  private async startProcess(): Promise<AzureToolServer> {
    try {
      const server = await this.start();

      this.process = server;

      return await this.keepUnlessClosed(server);
    } finally {
      this.starting = null;
    }
  }

  // A close that came while the process was starting must not leave the new process running.
  private async keepUnlessClosed(server: AzureToolServer): Promise<AzureToolServer> {
    if (this.closed) {
      await this.stopProcess();
      throw new Error("the server was replaced or stopped");
    }

    return server;
  }

  private armIdleTimer(): void {
    this.clearIdleTimer();

    if (this.closed || this.activeCalls > 0 || !this.process) {
      return;
    }

    this.idleTimer = setTimeout(() => void this.stopProcess(), this.idleMs);
    this.idleTimer.unref();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  // The tool list and the start stay; a process that fails to close is logged and forgotten.
  private async stopProcess(): Promise<void> {
    const server = this.process;

    this.process = null;

    if (!server) {
      return;
    }

    try {
      await server.close();
    } catch (error) {
      console.error("a shared Azure MCP server did not close:", error);
    }
  }
}

function failedCall(reason: string): AzureMcpAnswer {
  return { ok: false, message: `The Azure MCP server failed: ${reason}`, denied: false };
}
