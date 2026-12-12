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
  readonly stoppedContainers: string[] = [];
  /** Host ports other containers (or processes) hold: a container that publishes one is listed as taking it, or won't start, as told. */
  readonly foreignPorts = new Set<number>();
  /** Ports a start fails on with "port is already allocated", as when a process outside Docker holds it. */
  readonly busyPorts = new Set<number>();
  responder: ExecResponder = () => ({});
  ownHostname = "service-container";
  ownNetworks: string[] = ["compose_default"];
  failStart = false;
  /** Errors the next creates and starts fail with, one each, in order; after them they succeed again. */
  readonly createFailures: Error[] = [];
  readonly startFailures: Error[] = [];
  /** Fails stopping a container with this error. */
  failStopWith: Error | null = null;
  /** Containers (by name) whose inspect fails with this error, as when one is removed between the list and the inspect. */
  readonly inspectErrors = new Map<string, Error>();
  /** Containers (by name) whose removal fails with this error, as when another call removed them first. */
  readonly removeErrors = new Map<string, Error>();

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

    return [...matching.map((container) => this.summaryOf(container)), ...this.foreignContainers(wanted)];
  }

  async createContainer(options: ContainerCreateOptions): Promise<{ start: () => Promise<void> }> {
    const name = options.name ?? "";
    const failure = this.createFailures.shift();

    if (failure) {
      throw failure;
    }

    if (this.containers.some((container) => container.name === name)) {
      throw Object.assign(new Error(`Conflict. The container name "/${name}" is already in use`), { statusCode: 409 });
    }

    const container = this.add(name, options.Labels ?? {}, "created");

    container.options = options;

    return { start: () => this.start(container) };
  }

  getContainer(nameOrId: string): unknown {
    const container = this.containers.find((candidate) => candidate.name === nameOrId || `id-${candidate.name}` === nameOrId);

    return {
      inspect: async () => this.inspectContainer(nameOrId, container),
      remove: async () => this.removeContainer(container?.name ?? nameOrId),
      stop: async () => this.stopContainer(container?.name ?? nameOrId),
      start: async () => this.startNamed(container, nameOrId),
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

  // Its address on the network it was created on (compose_default for one the module did not create), unless it has none.
  private networksOf(container: FakeContainer): Record<string, { IPAddress: string }> {
    const ip = container.ip === undefined ? `172.18.0.${this.containers.indexOf(container) + 2}` : container.ip;
    const network = container.options?.HostConfig?.NetworkMode ?? "compose_default";

    return ip === null ? {} : { [network]: { IPAddress: ip } };
  }

  private summaryOf(container: FakeContainer): unknown {
    const ports = container.state === "running" ? publishedPortsOf(container) : [];

    return { Id: `id-${container.name}`, Names: [`/${container.name}`], Labels: container.labels, State: container.state, Created: CREATED_AT, NetworkSettings: { Networks: this.networksOf(container) }, Ports: ports.map((port) => ({ IP: "127.0.0.1", PrivatePort: 1433, PublicPort: port, Type: "tcp" })) };
  }

  // One stranger's container that publishes every foreign port; it carries no label, so a labelled lookup never sees it.
  private foreignContainers(wanted: string[]): unknown[] {
    const published = [...this.foreignPorts].map((port) => ({ IP: "0.0.0.0", PrivatePort: 5432, PublicPort: port, Type: "tcp" }));

    return wanted.length === 0 && published.length > 0 ? [{ Id: "id-stranger", Names: ["/stranger"], Labels: {}, State: "running", Created: CREATED_AT, Ports: published }] : [];
  }

  private async start(container: FakeContainer): Promise<void> {
    const failure = this.startFailures.shift();

    if (failure) {
      throw failure;
    }

    if (this.failStart) {
      throw new Error("start failed");
    }

    const busy = publishedPortsOf(container).find((port) => this.busyPorts.has(port));

    if (busy !== undefined) {
      throw new Error(`driver failed programming external connectivity on endpoint ${container.name}: Bind for 127.0.0.1:${busy} failed: port is already allocated`);
    }

    container.state = "running";
  }

  // Starting a container that exists and is stopped; one that runs answers 304 as Docker does.
  private async startNamed(container: FakeContainer | undefined, nameOrId: string): Promise<void> {
    if (!container) {
      throw Object.assign(new Error(`No such container: ${nameOrId}`), { statusCode: 404 });
    }

    if (container.state === "running") {
      throw Object.assign(new Error("container already started"), { statusCode: 304 });
    }

    await this.start(container);
  }

  private inspectContainer(nameOrId: string, container: FakeContainer | undefined): unknown {
    const error = this.inspectErrors.get(container?.name ?? nameOrId);

    if (error) {
      throw error;
    }

    if (nameOrId === this.ownHostname) {
      return { NetworkSettings: { Networks: Object.fromEntries(this.ownNetworks.map((network) => [network, {}])) } };
    }

    if (!container) {
      throw Object.assign(new Error(`No such container: ${nameOrId}`), { statusCode: 404 });
    }

    return { State: { Status: container.state }, Image: `sha256:${container.options?.Image}`, Config: { Image: container.options?.Image }, HostConfig: { NetworkMode: container.options?.HostConfig?.NetworkMode, Memory: container.options?.HostConfig?.Memory ?? 0, PortBindings: bindingsOf(container) } };
  }

  private stopContainer(name: string): void {
    if (this.failStopWith) {
      throw this.failStopWith;
    }

    const container = this.containers.find((candidate) => candidate.name === name);

    if (container?.state !== "running") {
      throw Object.assign(new Error("container already stopped"), { statusCode: 304 });
    }

    container.state = "exited";
    this.stoppedContainers.push(name);
  }

  private removeContainer(name: string): void {
    const failure = this.removeErrors.get(name);

    if (failure) {
      throw failure;
    }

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

function publishedPortsOf(container: FakeContainer): number[] {
  const bindings = Object.values(container.options?.HostConfig?.PortBindings ?? {}).flat() as { HostPort: string }[];

  return [...bindings.map((binding) => Number(binding.HostPort)), ...(container.boundPorts ?? [])];
}

function bindingsOf(container: FakeContainer): Record<string, { HostIp: string; HostPort: string }[]> {
  return { "1433/tcp": publishedPortsOf(container).map((port) => ({ HostIp: "127.0.0.1", HostPort: String(port) })) };
}

// "key" matches any value; "key=value" an exact one.
function matchesLabel(labels: Record<string, string>, filter: string): boolean {
  const [key, ...value] = filter.split("=");

  return value.length === 0 ? key in labels : labels[key] === value.join("=");
}
