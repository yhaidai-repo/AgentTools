import type { DenoTool } from "./DenoTool";
import type { BuildFailure } from "./models/BuildFailure";
import type { BuildWorkspace } from "./models/BuildWorkspace";
import type { TrustedSdk } from "./models/TrustedSdk";
import { refusal } from "./refusal";
import { sourcesProblem } from "./sourcesProblem";

// Bundles the entry into one file and refuses a bundle that took in anything but the checked modules and the SDK.
export async function bundleProblem(deno: DenoTool, workspace: BuildWorkspace, sdk: TrustedSdk, checkedFiles: string[]): Promise<BuildFailure | null> {
  const args = ["bundle", ...workspace.denoFlags, "--sourcemap=external", "--output", workspace.bundlePath, workspace.entry];
  const bundled = await deno.run(args, workspace.root);

  if (!bundled.ok) {
    return bundled;
  }

  return refusal(await sourcesProblem(workspace, checkedFiles, [sdk.sourceFolder, sdk.zodFolder]));
}
