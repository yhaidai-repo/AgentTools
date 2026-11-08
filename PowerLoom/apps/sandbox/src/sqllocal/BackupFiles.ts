import type { BackupMeta } from "./models/BackupMeta";
import type { SqlBackup } from "./models/SqlBackup";
import type { SqlContainerShell } from "./SqlContainerShell";
import { BACKUP_FOLDER } from "./sqlLocalNames";

const FILE_DEADLINE_MS = 60_000;
const SEPARATOR = "\t";

// Every backup is two files in the backup volume: <id>.bak, SQL Server's own, and <id>.json, its label, kind, database
// and time. One line per backup: id, the .bak's size in bytes, the json.
const LIST_SCRIPT = [
  'cd -- "$1"',
  'for meta in *.json; do',
  '  [ -e "$meta" ] || continue',
  '  id="${meta%.json}"',
  '  printf "%s\\t%s\\t" "$id" "$(stat -c %s "$id.bak" 2>/dev/null || echo 0)"',
  '  cat "$meta"',
  "  echo",
  "done",
].join("\n");

// The files of one instance's backup volume, read and written through exec in its container.
export class BackupFiles {
  constructor(
    private readonly shell: SqlContainerShell,
    private readonly container: string,
  ) {}

  pathOf(id: string): string {
    return `${BACKUP_FOLDER}/${id}.bak`;
  }

  // A new named volume mounted inside another is created root-owned when the image has no such folder; SQL Server
  // writes as mssql.
  async prepareFolder(): Promise<void> {
    await this.run(["sh", "-c", 'mkdir -p -- "$1" && chown mssql -- "$1"', "sh", BACKUP_FOLDER], "root");
  }

  /** Newest first. */
  async list(): Promise<SqlBackup[]> {
    const result = await this.run(["sh", "-c", LIST_SCRIPT, "sh", BACKUP_FOLDER]);
    const backups = result.split("\n").flatMap((line) => backupOf(line));

    return backups.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async find(id: string): Promise<SqlBackup | null> {
    return (await this.list()).find((backup) => backup.id === id) ?? null;
  }

  async save(meta: BackupMeta): Promise<void> {
    await this.run(["sh", "-c", 'cat > "$1"', "sh", `${BACKUP_FOLDER}/${meta.id}.json`], undefined, Buffer.from(JSON.stringify(meta), "utf8"));
  }

  async remove(id: string): Promise<void> {
    await this.run(["rm", "-f", "--", this.pathOf(id), `${BACKUP_FOLDER}/${id}.json`]);
  }

  private async run(argv: string[], user?: string, stdin?: Buffer): Promise<string> {
    const result = await this.shell.run(this.container, argv, { user, stdin, deadlineMs: FILE_DEADLINE_MS });

    if (result.exitCode !== 0) {
      throw new Error(`Reading or writing the backup folder of ${this.container} failed: ${result.stderr.trim() || `exit code ${result.exitCode}`}`);
    }

    return result.stdout.toString("utf8");
  }
}

function backupOf(line: string): SqlBackup[] {
  const [id, size, ...json] = line.split(SEPARATOR);

  if (!id || !size || json.length === 0) {
    return [];
  }

  const meta = parseMeta(json.join(SEPARATOR));

  return meta ? [{ ...meta, id, sizeBytes: Number(size) || 0 }] : [];
}

// A json that doesn't parse is a file someone else put in the volume: the backup is skipped, the list still answers.
function parseMeta(text: string): BackupMeta | null {
  try {
    return JSON.parse(text) as BackupMeta;
  } catch {
    return null;
  }
}
