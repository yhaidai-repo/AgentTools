import { tmpdir } from "node:os";
import { withScriptFolder } from "../withScriptFolder";
import { bundleProblem } from "./bundleProblem";
import { PROBE_FAILURE_SECONDS } from "./constants";
import type { DenoTool } from "./DenoTool";
import type { BuildFailure } from "./models/BuildFailure";
import type { BuildStep } from "./models/BuildStep";
import type { Toolchain } from "./models/Toolchain";
import type { TrustedSdk } from "./models/TrustedSdk";
import { toolchainKey } from "./toolchainKey";
import { trustedSdk } from "./trustedSdk";
import { writeWorkspace } from "./writeWorkspace";

const EMPTY_MODULE = { path: "main.ts", content: Buffer.from("export {};\n") };

export class ToolchainProbe {
  private found: Toolchain | null = null;
  private failed: { failure: BuildFailure; until: number } | null = null;

  constructor(
    private readonly tempRoot: string,
    private readonly sdkEntry?: string,
  ) {}

  /**
   * Looked up once, since the toolchain changes only with a new image. A failure is answered again for a while, so that
   * not every load starts Deno to hear the same, and then tried again.
   */
  async current(deno: DenoTool): Promise<BuildStep<Toolchain>> {
    if (this.found !== null) {
      return { ok: true, value: this.found };
    }

    if (this.failed !== null && Date.now() < this.failed.until) {
      return this.failed.failure;
    }

    const probed = await this.probe(deno);

    if (probed.ok) {
      this.found = probed.value;
    } else {
      this.remember(probed, deno);
    }

    return probed;
  }

  // A probe the load's deadline cut says nothing about the toolchain.
  private remember(failure: BuildFailure, deno: DenoTool): void {
    if (deno.hasTimeLeft) {
      this.failed = { failure, until: Date.now() + PROBE_FAILURE_SECONDS * 1000 };
    }
  }

  private async probe(deno: DenoTool): Promise<BuildStep<Toolchain>> {
    const version = await deno.run(["--version"], tmpdir());

    if (!version.ok) {
      return version;
    }

    const sdk = await trustedSdk(this.sdkEntry);
    const broken = await this.bundlerFailure(deno, sdk);

    if (broken !== null) {
      return broken;
    }

    const key = await toolchainKey(version.value, sdk, deno.timeoutSeconds);

    if (!key.ok) {
      return { ...key, lasting: false };
    }

    return { ok: true, value: { sdk, key: key.value } };
  }

  // `deno bundle` fetches esbuild on first use. An empty module is bundled first, so that a bundler that can't run is
  // never kept as an action's failure.
  private bundlerFailure(deno: DenoTool, sdk: TrustedSdk): Promise<BuildFailure | null> {
    return withScriptFolder(this.tempRoot, async (folder) => {
      const workspace = await writeWorkspace(folder.work, [EMPTY_MODULE], EMPTY_MODULE.path, sdk);
      const failed = await bundleProblem(deno, workspace, sdk, [EMPTY_MODULE.path]);

      return failed === null ? null : { ...failed, lasting: false };
    });
  }
}
