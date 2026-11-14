import type { FileHost, FileResult } from "@agenttools/runtime";
import type { SandboxAnswer } from "@powerloom/sandbox";
import type { RunSandboxHandle } from "./RunSandboxHandle";
import { withUntrustedNote } from "./untrustedNote";

/** The file tools of a run, done in the run's sandbox container: a file is read and changed as the sandbox's user, over the worktree it mounts (control paths read-only), so no file call of the run
 *  touches the runner's own file system. This is the run's FileHost; a sandbox that cannot be reached answers with the reason and the tool never falls back to the runner's files. */
export class SandboxFiles implements FileHost {
  constructor(private readonly handle: RunSandboxHandle) {}

  async read(path: string, window: { offset?: number; limit?: number }): Promise<FileResult> {
    const answer = await this.handle.readFile({ path, ...window });

    return answer.ok ? { ok: true, text: withUntrustedNote(this.handle.state, answer.value.text) } : refusal(answer);
  }

  async edit(path: string, edit: { oldString: string; newString: string; replaceAll: boolean }): Promise<FileResult> {
    const answer = await this.handle.editFile({ path, ...edit });

    if (!answer.ok) {
      return refusal(answer);
    }

    const [from, to] = answer.value.lines;

    return { ok: true, text: `Edited ${path}: ${answer.value.count} replacement${answer.value.count === 1 ? "" : "s"}, the first at lines ${from}-${to}.` };
  }

  async write(path: string, content: string): Promise<FileResult> {
    const answer = await this.handle.writeFile({ path, content });

    return answer.ok ? { ok: true, text: `Wrote ${answer.value.path} (${answer.value.bytes} bytes).` } : refusal(answer);
  }
}

function refusal(answer: Extract<SandboxAnswer<unknown>, { ok: false }>): FileResult {
  return { ok: false, reason: answer.message };
}
