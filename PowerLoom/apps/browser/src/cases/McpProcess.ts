import { spawn, type ChildProcess } from "node:child_process";
import { connect } from "node:net";
import type { McpHandle } from "../models/McpHandle";
import type { McpLaunch } from "../models/McpLaunch";
import { mcpArguments } from "./mcpLaunch";

const START_TIMEOUT_MS = 30_000;
const POLL_MS = 250;
const STOP_GRACE_MS = 5_000;

// One Playwright MCP process serving one case over streamable HTTP on loopback. It runs in its own process group, so a
// stop ends the Chromium it started too.
export class McpProcess implements McpHandle {
  private constructor(
    private readonly child: ChildProcess,
    readonly port: number,
  ) {}

  static async start(launch: McpLaunch): Promise<McpHandle> {
    const child = spawn(process.execPath, mcpArguments(launch), { cwd: launch.folder, stdio: ["ignore", "pipe", "pipe"], detached: true });
    const mcp = new McpProcess(child, launch.port);

    child.stdout?.resume();
    child.stderr?.on("data", (chunk: Buffer) => console.error(`mcp ${launch.port}: ${chunk.toString("utf8").trimEnd()}`));
    await mcp.waitForPort();

    return mcp;
  }

  get hasExited(): boolean {
    return this.child.exitCode !== null || this.child.signalCode !== null;
  }

  async stop(): Promise<void> {
    if (this.hasExited) {
      return;
    }

    const exited = new Promise<void>((resolve) => this.child.once("exit", () => resolve()));

    this.signal("SIGTERM");

    const timer = setTimeout(() => this.signal("SIGKILL"), STOP_GRACE_MS);

    await exited;
    clearTimeout(timer);
  }

  private async waitForPort(): Promise<void> {
    const deadline = Date.now() + START_TIMEOUT_MS;

    while (!(await isListening(this.port))) {
      this.failIfGone(deadline);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  private failIfGone(deadline: number): void {
    if (this.hasExited) {
      throw new Error(`the Playwright MCP exited with ${this.child.exitCode ?? this.child.signalCode} before listening`);
    }

    if (Date.now() > deadline) {
      this.signal("SIGKILL");

      throw new Error(`the Playwright MCP didn't listen within ${START_TIMEOUT_MS / 1000} s`);
    }
  }

  private signal(signal: NodeJS.Signals): void {
    try {
      process.kill(-this.child.pid!, signal);
    } catch {
      this.child.kill(signal);
    }
  }
}

function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.destroy();
      resolve(true);
    });

    socket.on("error", () => resolve(false));
  });
}
