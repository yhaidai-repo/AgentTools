import { PassThrough, type Duplex } from "node:stream";
import type Docker from "dockerode";
import type { ContainerCreateOptions } from "dockerode";

export type FakeAnswer = { stdout: string; exitCode: number } | { stream: Duplex; exitCode: number };

export interface FakeVolume {
  Name: string;
  Labels: Record<string, string>;
  CreatedAt?: string;
}

// A Docker that answers containers, execs and volumes from memory and records what it was asked: for tests of what runs commands in a container, never a real one.
export class FakeExecDocker {
  readonly created: ContainerCreateOptions[] = [];
  readonly started: string[] = [];
  readonly removedContainers: string[] = [];
  readonly removedVolumes: string[] = [];
  readonly argvs: string[][] = [];
  volumes: FakeVolume[] = [];
  answer: (argv: string[]) => FakeAnswer = () => ({ stdout: "", exitCode: 0 });
  onContainerRemoved: (id: string) => void = () => undefined;
  private lastExitCode = 0;

  readonly docker = {
    modem: {
      demuxStream: (stream: Duplex, stdout: PassThrough) => {
        stream.on("data", (chunk: Buffer) => stdout.write(chunk));
      },
    },
    createContainer: async (options: ContainerCreateOptions) => {
      this.created.push(options);

      const id = `container-${this.created.length}`;

      return { id, start: async () => void this.started.push(id), remove: async () => this.removed(id) };
    },
    getContainer: (id: string) => ({
      remove: async () => this.removed(id),
      exec: async (options: { Cmd: string[] }) => ({ start: async () => this.streamOf(options.Cmd), inspect: async () => ({ Running: false, ExitCode: this.lastExitCode }) }),
    }),
    listVolumes: async () => ({ Volumes: this.volumes }),
    getVolume: (name: string) => ({ remove: async () => void this.removedVolumes.push(name) }),
  } as unknown as Docker;

  private removed(id: string): void {
    this.removedContainers.push(id);
    this.onContainerRemoved(id);
  }

  private streamOf(argv: string[]): Duplex {
    this.argvs.push(argv);

    const answer = this.answer(argv);

    this.lastExitCode = answer.exitCode;

    if ("stream" in answer) {
      return answer.stream;
    }

    const stream = new PassThrough();

    setImmediate(() => stream.end(answer.stdout));

    return stream;
  }
}
