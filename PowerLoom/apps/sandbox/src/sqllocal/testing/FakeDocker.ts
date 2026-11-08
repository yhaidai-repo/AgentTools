import { Duplex, PassThrough, type Writable } from "node:stream";
import type Docker from "dockerode";
import type { ContainerCreateOptions } from "dockerode";
import type { ExecCall } from "./ExecCall";
import type { ExecReply } from "./ExecReply";
import type { FakeContainer } from "./FakeContainer";

export type ExecResponder = (call: ExecCall) => ExecReply;

const CREATED_AT = 1_800_000_000;

// A Docker API with just what the Local SQL module calls, in memory. Exec calls are answered by `responder`.
export class FakeDocker {
  readonly containers: FakeContainer[] = [];
  readonly volumes = new Map<string, Record<string, string>>();
  readonly images = new Set<string>();
  readonly pulled: string[] = [];
  readonly execs: ExecCall[] = [];
  readonly removedContainers: string[] = [];
  readonly removedVolumes: string[] = [];
  responder: ExecResponder = () => ({});
  ownHostname = "service-container";
  ownNetworks: string[] = ["compose_default"];
  failStart = false;

  readonly modem = {
    demuxStream: (stream: FakeExecStream, stdout: Writable, stderr: Writable): void => stream.attach(stdout, stderr),
    followProgress: (_stream: unknown, done: (error: Error | null) => void): void => done(null),
  };

  asDocker(): Docker {
    return this as unknown as Docker;
  }

  /** A container as an earlier start of the service, or a stranger, would have left it. */
  add(name: string, labels: Record<string, string>, state = "running"): FakeContainer {
    const container: FakeContainer = { name, labels, state, options: null };

    this.containers.push(container);

    return container;
  }

  async listContainers(options: { all?: boolean; filters?: { label?: string[] } }): Promise<unknown[]> {
    const wanted = options.filters?.label ?? [];
    const matching = this.containers.filter((container) => wanted.every((filter) => matchesLabel(container.labels, filter)));

    return matching.map((container) => ({ Id: `id-${container.name}`, Names: [`/${container.name}`], Labels: container.labels, State: container.state, Created: CREATED_AT }));
  }

  async createContainer(options: ContainerCreateOptions): Promise<{ start: () => Promise<void> }> {
    const name = options.name ?? "";

    if (this.containers.some((container) => container.name === name)) {
      throw Object.assign(new Error(`Conflict. The container name "/${name}" is already in use`), { statusCode: 409 });
    }

    const container = this.add(name, options.Labels ?? {}, "created");

    container.options = options;

    return { start: () => this.start(container) };
  }

  getContainer(nameOrId: string): unknown {
    const container = this.containers.find((candidate) => candidate.name === nameOrId);

    return {
      inspect: async () => this.inspectContainer(nameOrId, container),
      remove: async () => this.removeContainer(nameOrId),
      exec: async (options: Record<string, unknown>) => this.createExec(nameOrId, options),
    };
  }

  async createVolume(options: { Name: string; Labels?: Record<string, string> }): Promise<void> {
    this.volumes.set(options.Name, this.volumes.get(options.Name) ?? options.Labels ?? {});
  }

  getVolume(name: string): unknown {
    return {
      inspect: async () => this.inspectVolume(name),
      remove: async () => {
        this.volumes.delete(name);
        this.removedVolumes.push(name);
      },
    };
  }

  getImage(name: string): unknown {
    return {
      inspect: async () => {
        if (!this.images.has(name)) {
          throw Object.assign(new Error(`No such image: ${name}`), { statusCode: 404 });
        }

        return {};
      },
    };
  }

  async pull(name: string): Promise<PassThrough> {
    this.pulled.push(name);
    this.images.add(name);

    return new PassThrough();
  }

  private async start(container: FakeContainer): Promise<void> {
    if (this.failStart) {
      throw new Error("start failed");
    }

    container.state = "running";
  }

  private inspectContainer(nameOrId: string, container: FakeContainer | undefined): unknown {
    if (nameOrId === this.ownHostname) {
      return { NetworkSettings: { Networks: Object.fromEntries(this.ownNetworks.map((network) => [network, {}])) } };
    }

    if (!container) {
      throw Object.assign(new Error(`No such container: ${nameOrId}`), { statusCode: 404 });
    }

    return { State: { Status: container.state } };
  }

  private removeContainer(name: string): void {
    const index = this.containers.findIndex((container) => container.name === name);

    this.containers.splice(index, 1);
    this.removedContainers.push(name);
  }

  private inspectVolume(name: string): unknown {
    const labels = this.volumes.get(name);

    if (!labels) {
      throw Object.assign(new Error(`No such volume: ${name}`), { statusCode: 404 });
    }

    return { Name: name, Labels: labels };
  }

  private createExec(container: string, options: Record<string, unknown>): unknown {
    const call: ExecCall = { container, argv: options.Cmd as string[], env: (options.Env as string[] | undefined) ?? [], user: options.User as string | undefined, stdin: "" };
    const hasStdin = options.AttachStdin === true;
    let reply: ExecReply = {};

    return {
      start: async () => new FakeExecStream(hasStdin, (stdin) => {
        call.stdin = stdin;
        this.execs.push(call);
        reply = this.responder(call);

        return reply;
      }),
      inspect: async () => ({ ExitCode: reply.exitCode ?? 0 }),
    };
  }
}

// The hijacked stream of an exec: stdin written to it is collected, and once the input ends (at once without stdin)
// the reply is written to the stdout and stderr sinks the module attached.
class FakeExecStream extends Duplex {
  private readonly input: Buffer[] = [];
  private stdout: Writable | null = null;
  private stderr: Writable | null = null;

  constructor(
    hasStdin: boolean,
    private readonly run: (stdin: string) => ExecReply,
  ) {
    super();

    if (!hasStdin) {
      setImmediate(() => this.complete());
    }
  }

  attach(stdout: Writable, stderr: Writable): void {
    this.stdout = stdout;
    this.stderr = stderr;
    this.on("data", () => undefined);
  }

  _read(): void {
    // Everything arrives from complete().
  }

  _write(chunk: Buffer, _encoding: string, done: () => void): void {
    this.input.push(chunk);
    done();
  }

  _final(done: () => void): void {
    this.complete();
    done();
  }

  private complete(): void {
    const reply = this.run(Buffer.concat(this.input).toString("utf8"));

    this.stdout?.write(reply.stdout ?? "");
    this.stderr?.write(reply.stderr ?? "");
    this.push(null);
  }
}

// "key" matches any value; "key=value" an exact one.
function matchesLabel(labels: Record<string, string>, filter: string): boolean {
  const [key, ...value] = filter.split("=");

  return value.length === 0 ? key in labels : labels[key] === value.join("=");
}
