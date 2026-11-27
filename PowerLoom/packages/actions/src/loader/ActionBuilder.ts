import { mkdir } from "node:fs/promises";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { denoArguments } from "../denoArguments";
import type { ScriptFolder } from "../models/ScriptFolder";
import { withScriptFolder } from "../withScriptFolder";
import { bundleProblem } from "./bundleProblem";
import type { DenoTool } from "./DenoTool";
import { describedSchema } from "./describedSchema";
import { fileNameProblem } from "./fileNameProblem";
import { graphProblem } from "./graphProblem";
import type { ActionFile } from "./models/ActionFile";
import type { BuildFailure } from "./models/BuildFailure";
import type { BuildStep } from "./models/BuildStep";
import type { BuildWorkspace } from "./models/BuildWorkspace";
import type { BuiltAction } from "./models/BuiltAction";
import type { DenoGraph } from "./models/DenoGraph";
import type { TrustedSdk } from "./models/TrustedSdk";
import { moduleFiles } from "./moduleFiles";
import { readableError } from "./readableError";
import { refusal } from "./refusal";
import { syntaxProblem } from "./syntaxProblem";
import { writeWorkspace } from "./writeWorkspace";

export class ActionBuilder {
  constructor(
    private readonly deno: DenoTool,
    private readonly tempRoot: string,
  ) {}

  /** Builds in a temporary folder and hands the finished bundle to `keep` before the folder is removed. */
  build(files: ActionFile[], entry: string, sdk: TrustedSdk, keep: (built: BuiltAction) => Promise<BuiltAction>): Promise<BuildStep<BuiltAction>> {
    return withScriptFolder(this.tempRoot, async (folder) => {
      const workspace = await writeWorkspace(folder.work, files, entry, sdk);
      const built = await this.builtIn(workspace, files, sdk, folder);

      if (!built.ok) {
        return { ...built, error: readableError(built.error, workspace) };
      }

      return { ok: true, value: await keep(built.value) };
    });
  }

  private async builtIn(workspace: BuildWorkspace, files: ActionFile[], sdk: TrustedSdk, folder: ScriptFolder): Promise<BuildStep<BuiltAction>> {
    const failed = await this.bundleFailure(workspace, files, sdk);

    if (failed !== null) {
      return failed;
    }

    const schema = await this.describe(workspace, folder.denoCache);

    if (!schema.ok) {
      return schema;
    }

    return { ok: true, value: { bundlePath: workspace.bundlePath, inputSchema: schema.value } };
  }

  // In this order: Deno checks types and bundles only code that passed both import checks, so no error quotes an outside file.
  private async bundleFailure(workspace: BuildWorkspace, files: ActionFile[], sdk: TrustedSdk): Promise<BuildFailure | null> {
    const modules = await this.ownModules(workspace, files, sdk);

    if (!modules.ok) {
      return modules;
    }

    const paths = modules.value.map((file) => file.path);

    return (
      refusal(syntaxProblem(modules.value)) ??
      (await this.typeFailure(workspace)) ??
      (await bundleProblem(this.deno, workspace, sdk, paths))
    );
  }

  /** The action's files that its module graph lists, when the names are sound and every import of the graph is allowed. */
  private async ownModules(workspace: BuildWorkspace, files: ActionFile[], sdk: TrustedSdk): Promise<BuildStep<ActionFile[]>> {
    const badName = refusal(fileNameProblem(files));

    if (badName !== null) {
      return badName;
    }

    const info = await this.deno.run(["info", "--json", ...workspace.denoFlags, workspace.entry], workspace.root);

    if (!info.ok) {
      return info;
    }

    return checkedModules(JSON.parse(info.value) as DenoGraph, workspace, files, sdk);
  }

  private async typeFailure(workspace: BuildWorkspace): Promise<BuildFailure | null> {
    const checked = await this.deno.run(["check", ...workspace.denoFlags, workspace.entry], workspace.root);

    return checked.ok ? null : checked;
  }

  // Describing runs the script's own code, so it gets what a call without declared hosts gets: its flags and an empty folder.
  private async describe(workspace: BuildWorkspace, denoCache: string): Promise<BuildStep<Record<string, unknown>>> {
    const emptyFolder = join(workspace.root, "describe");
    const declares = { reads: [], writes: [], hosts: [], secrets: [] };
    const args = [...denoArguments({ bundlePath: workspace.bundlePath, declares, timeoutSeconds: 0 }), "--describe"];

    await mkdir(emptyFolder);

    const described = await this.deno.run(args, emptyFolder, denoCache);

    if (!described.ok) {
      return described;
    }

    const schema = describedSchema(described.value);

    return schema.ok ? schema : { ...schema, lasting: true };
  }
}

function checkedModules(graph: DenoGraph, workspace: BuildWorkspace, files: ActionFile[], sdk: TrustedSdk): BuildStep<ActionFile[]> {
  const actionFolderUrl = pathToFileURL(`${workspace.actionFolder}${sep}`).href;
  const refused = refusal(graphProblem(graph, actionFolderUrl, sdk.entryUrl));

  if (refused !== null) {
    return refused;
  }

  const modules = moduleFiles(graph, actionFolderUrl, files);

  return modules.ok ? modules : { ...modules, lasting: true };
}
