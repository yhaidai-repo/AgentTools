import { tmpdir } from "node:os";
import { withScriptFolder } from "../withScriptFolder";
import { bundleProblem } from "./bundleProblem";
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

  constructor(
    private readonly tempRoot: string,
    private readonly sdkEntry?: string,
  ) {}

  /** Looked up once, since the toolchain changes only with a new image; a failure is tried again. */
  async current(deno: DenoTool): Promise<BuildStep<Toolchain>> {
    if (this.found !== null) {
      return { ok: true, value: this.found };
    }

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

    this.found = { sdk, key: key.value };

    return { ok: true, value: this.found };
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
