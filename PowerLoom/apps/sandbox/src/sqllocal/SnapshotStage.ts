import { randomBytes } from "node:crypto";
import type { Readable } from "node:stream";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import type { StagedSnapshot } from "./models/StagedSnapshot";
import { refuse, succeed } from "./outcomes";
import type { SqlContainerShell } from "./SqlContainerShell";

const STAGE_DEADLINE_MS = 10 * 60_000;
const FILE_DEADLINE_MS = 2 * 60_000;
const STAGE_ROOT = "/tmp";

// A snapshot folder's tar is unpacked inside the container, where sqlcmd reads its files; tar drops a leading / and
// refuses .. in a member's name, and --no-same-owner keeps the owners of the machine that made it.
const UNPACK_SCRIPT = 'rm -rf -- "$1" && mkdir -p -- "$1" && tar -x --no-same-owner -C "$1"';

// Puts a snapshot folder's tar into one instance's container, reads its files and removes it again.
const LEFTOVER_AGE_MINUTES = "+60";

export class SnapshotStage {
  constructor(
    private readonly shell: SqlContainerShell,
    private readonly container: string,
  ) {}

  async stage(tar: Readable): Promise<SqlLocalOutcome<StagedSnapshot>> {
    const folder = `${STAGE_ROOT}/sql-load-${randomBytes(6).toString("hex")}`;

    await this.removeLeftovers();

    return this.unpackAndList(folder, tar);
  }

  private async unpackAndList(folder: string, tar: Readable): Promise<SqlLocalOutcome<StagedSnapshot>> {
    try {
      const unpacked = await this.shell.run(this.container, ["sh", "-c", UNPACK_SCRIPT, "sh", folder], { stdin: tar, deadlineMs: STAGE_DEADLINE_MS });

      if (unpacked.exitCode !== 0) {
        await this.remove({ folder, files: [] });

        return refuse(400, `The body is not a tar of a snapshot folder: ${unpacked.stderr.trim() || `exit code ${unpacked.exitCode}`}`);
      }

      return succeed({ folder, files: await this.listFiles(folder) });
    } catch (error) {
      await this.remove({ folder, files: [] });

      throw error;
    }
  }

  // Loads on one container run one at a time, so a folder left by a load the service stopped mid-way is none in progress.
  private async removeLeftovers(): Promise<void> {
    await this.shell.run(this.container, ["find", STAGE_ROOT, "-maxdepth", "1", "-name", "sql-load-*", "-mmin", LEFTOVER_AGE_MINUTES, "-exec", "rm", "-rf", "{}", "+"], { deadlineMs: FILE_DEADLINE_MS });
  }

  /** A file of the folder as text. */
  async read(staged: StagedSnapshot, file: string): Promise<string> {
    const result = await this.shell.run(this.container, ["cat", "--", `${staged.folder}/${file}`], { deadlineMs: FILE_DEADLINE_MS });

    if (result.exitCode !== 0) {
      throw new Error(`Reading ${file} of the unpacked snapshot failed: ${result.stderr.trim() || `exit code ${result.exitCode}`}`);
    }

    return result.stdout.toString("utf8");
  }

  async remove(staged: StagedSnapshot): Promise<void> {
    await this.shell.run(this.container, ["rm", "-rf", "--", staged.folder], { deadlineMs: FILE_DEADLINE_MS });
  }

  // Regular files only: a link in the tar to a file elsewhere in the container is not followed.
  private async listFiles(folder: string): Promise<string[]> {
    const result = await this.shell.run(this.container, ["find", folder, "-type", "f"], { deadlineMs: FILE_DEADLINE_MS });
    const paths = result.stdout.toString("utf8").split("\n").filter((line) => line.length > 0);

    return paths.map((path) => path.slice(folder.length + 1));
  }
}
