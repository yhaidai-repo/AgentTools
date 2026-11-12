import { GSD_TOOLS } from "../planning/localPlanningInspector";
import type { PlanningInspector } from "../planning/PlanningInspector";
import type { RunSandboxHandle } from "./RunSandboxHandle";

const INSPECT_TIMEOUT_MS = 60_000;
const READ_TIMEOUT_MS = 30_000;
const RESULT_FILE = "/workspace/.out/planning-inspect.b64";
// The sandbox cuts a command's output at 30,000 characters: the result is read in slices of base64 (a multiple of 4 characters),
// so no multi-byte character is split.
const SLICE_CHARS = 24_000;

/** `planning inspect` in the run's sandbox, in the worktree: GSD's tool is a file of the worktree, which the run can write, so it
 *  runs where the runner's secrets are not. The runner reads only what the tool printed. */
export function sandboxPlanningInspector(handle: RunSandboxHandle): PlanningInspector {
  return async (worktree) => {
    const folder = worktree.replace(/\\/g, "/");
    const written = await runIn(handle, folder, `mkdir -p /workspace/.out && node ${GSD_TOOLS.replace(/\\/g, "/")} planning inspect 2>/dev/null | base64 -w 0 > ${RESULT_FILE} && wc -c < ${RESULT_FILE}`, INSPECT_TIMEOUT_MS);
    const size = Number.parseInt(written, 10);

    if (!Number.isFinite(size) || size <= 0) {
      throw new Error("planning inspect printed nothing in the sandbox: GSD's tool is missing or failed.");
    }

    return JSON.parse(Buffer.from(await readSlices(handle, folder, size), "base64").toString("utf8"));
  };
}

async function readSlices(handle: RunSandboxHandle, folder: string, size: number): Promise<string> {
  const slices: string[] = [];

  for (let offset = 0; offset < size; offset += SLICE_CHARS) {
    slices.push((await runIn(handle, folder, `dd if=${RESULT_FILE} bs=${SLICE_CHARS} skip=${offset / SLICE_CHARS} count=1 2>/dev/null`, READ_TIMEOUT_MS)).trim());
  }

  return slices.join("");
}

async function runIn(handle: RunSandboxHandle, cwd: string, command: string, timeoutMs: number): Promise<string> {
  const answer = await handle.run({ command, cwd, timeoutMs });

  if (!answer.ok) {
    throw new Error(answer.message);
  }

  if (answer.value.exitCode !== 0) {
    throw new Error(`planning inspect failed in the sandbox (exit code ${answer.value.exitCode ?? "timeout"}): ${answer.value.output.slice(0, 300)}`);
  }

  return answer.value.output;
}
