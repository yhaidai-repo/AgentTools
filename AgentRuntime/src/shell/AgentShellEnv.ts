import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { forwardSlashes } from "./forwardSlashes";
import { shellEnvironment } from "./shellEnvironment";
import { shellQuote } from "./shellQuote";

const HOME_PREFIX = "agenttools-shell-";
// PATH is read by the outer shell, in its own notation (Git Bash on Windows is not the runner's), so `bash` is found.
const CLEAN_START = 'env -i "PATH=$PATH"';
const SHELL = "bash --noprofile --norc -c";

// Claude Code's Bash tool hands its command to a shell that inherits the process's whole environment, and the process
// holds the Claude token among other variables. A command is rewritten to run under `env -i`, so the agent's shell is built
// from the list in shellEnvironment alone. That is the whole protection: the CLI process's own memory
// (`/proc/$PPID/environ`) is not covered, and only a sandbox covers it.
// The tool keeps the shell's folder from one call to the next by asking the shell where it ended; the command runs in a shell
// of its own now, so it reports its last folder and the outer shell goes there.
export class AgentShellEnv {
  private home: string | null = null;
  private calls = 0;

  constructor(private readonly runEnv: Record<string, string> = {}, private readonly runnerEnv: NodeJS.ProcessEnv = process.env, private readonly root: string = tmpdir()) {}

  /** `command` as a command that runs it under the clean environment and leaves the outer shell in the folder it ended in. */
  wrap(command: string): string {
    const home = this.homeFolder();
    const folderFile = `${home}/folder-${(this.calls += 1)}`;
    const assignments = Object.entries(shellEnvironment(this.runnerEnv, this.runEnv, home, forwardSlashes(this.root)));
    const script = `trap ${shellQuote(`pwd -P > ${shellQuote(folderFile)}`)} EXIT\n${command}`;
    const inner = `${CLEAN_START} ${assignments.map(([name, value]) => shellQuote(`${name}=${value}`)).join(" ")} ${SHELL} ${shellQuote(script)}`;

    return `${inner}; __agent_status=$?; cd -- "$(cat ${shellQuote(folderFile)} 2>/dev/null)" 2>/dev/null; rm -f ${shellQuote(folderFile)}; (exit $__agent_status)`;
  }

  /** Removes the run's temp home. */
  dispose(): void {
    if (this.home) {
      rmSync(this.home, { recursive: true, force: true });
      this.home = null;
    }
  }

  private homeFolder(): string {
    this.home ??= forwardSlashes(mkdtempSync(join(this.root, HOME_PREFIX)));

    return this.home;
  }
}
