import type { ExecCall } from "./ExecCall";
import type { ExecReply } from "./ExecReply";
import type { FakeBackupFile } from "./FakeBackupFile";

type Tables = Map<string, number>;

const FOLDER_PATTERN = /^\/tmp\/sql-load-[0-9a-f]+$/;

// What runs inside the SQL Server container, in memory: sqlcmd over databases of tables with row counts, and the sh,
// find, cat and rm the module runs for its files. The scripts a test stages are written in a tiny language:
//   TABLE m.User          creates the table, empty
//   ROWS m.User 3         adds 3 rows to it
//   FAIL Msg 1, Level 16  prints an error (the run exits 1 when sqlcmd was told to stop on errors)
export class FakeSqlServer {
  readonly databases = new Map<string, Tables>();
  readonly backupFiles = new Map<string, FakeBackupFile>();
  readonly metaFiles = new Map<string, string>();
  readonly staged = new Map<string, Record<string, string>>();
  readonly statements: string[] = [];
  readonly scriptRuns: { path: string; database: string; stopOnError: boolean }[] = [];
  /** What the next unpack of a snapshot tar produces. */
  snapshotFolder: Record<string, string> = {};
  expectedPassword: string | null = null;
  ready = true;
  unpackError: string | null = null;
  restoreError: string | null = null;
  backupError: string | null = null;
  metaWriteError: string | null = null;
  chownRuns: { user: string | undefined; folder: string }[] = [];

  readonly respond = (call: ExecCall): ExecReply => {
    const [command, ...args] = call.argv;

    if (command.endsWith("sqlcmd")) {
      return this.sqlcmd(call);
    }

    return this.tool(command, args, call);
  };

  addDatabase(name: string, tables: Record<string, number> = {}): void {
    this.databases.set(name, new Map(Object.entries(tables)));
  }

  private tool(command: string, args: string[], call: ExecCall): ExecReply {
    const tools: Record<string, () => ExecReply> = {
      sh: () => this.shellScript(args, call),
      find: () => ({ stdout: this.filesOf(args[0]).map((file) => `${args[0]}/${file}\n`).join("") }),
      cat: () => this.catFile(args[args.length - 1]),
      rm: () => this.remove(args),
    };

    return (tools[command] ?? (() => ({ exitCode: 127, stderr: `${command}: not found` })))();
  }

  private shellScript(args: string[], call: ExecCall): ExecReply {
    const script = args[1];
    const argument = args[3];

    if (script.includes("tar -x")) {
      return this.unpack(argument);
    }

    if (script.includes("for meta in")) {
      return { stdout: this.listBackups() };
    }

    if (script.includes("cat >") && this.metaWriteError) {
      return { exitCode: 1, stderr: this.metaWriteError };
    }

    if (script.includes("cat >")) {
      this.metaFiles.set(argument, call.stdin);

      return {};
    }

    this.chownRuns.push({ user: call.user, folder: argument });

    return {};
  }

  private unpack(folder: string): ExecReply {
    if (this.unpackError) {
      return { exitCode: 2, stderr: this.unpackError };
    }

    this.staged.set(folder, { ...this.snapshotFolder });

    return {};
  }

  private listBackups(): string {
    const lines = [...this.metaFiles.entries()].map(([path, json]) => {
      const id = path.slice(path.lastIndexOf("/") + 1, -".json".length);
      const size = this.backupFiles.has(path.replace(/\.json$/, ".bak")) ? 4096 : 0;

      return `${id}\t${size}\t${json}\n`;
    });

    return lines.join("");
  }

  private filesOf(folder: string): string[] {
    return Object.keys(this.staged.get(folder) ?? {});
  }

  private catFile(path: string): ExecReply {
    const folder = path.slice(0, path.indexOf("/", "/tmp/sql-load-".length));
    const content = this.staged.get(folder)?.[path.slice(folder.length + 1)];

    return content === undefined ? { exitCode: 1, stderr: `cat: ${path}: No such file or directory` } : { stdout: content };
  }

  private remove(args: string[]): ExecReply {
    const targets = args.filter((arg) => !arg.startsWith("-"));

    targets.forEach((target) => this.removeTarget(target));

    return {};
  }

  private removeTarget(target: string): void {
    this.staged.delete(target);
    this.backupFiles.delete(target);
    this.metaFiles.delete(target);
  }

  private sqlcmd(call: ExecCall): ExecReply {
    const argv = call.argv;
    const database = argv[argv.indexOf("-d") + 1];
    const stopOnError = argv.includes("-b");

    if (this.expectedPassword !== null && !call.env.includes(`SQLCMDPASSWORD=${this.expectedPassword}`)) {
      return { exitCode: 1, stderr: "Sqlcmd: Error: Microsoft ODBC Driver 18 for SQL Server : Login failed for user 'sa'." };
    }

    if (!this.ready) {
      return { exitCode: 1, stderr: "Sqlcmd: Error: Microsoft ODBC Driver 18 for SQL Server : TCP Provider: Error code 0x2749." };
    }

    return argv.includes("-i") ? this.runScript(argv[argv.indexOf("-i") + 1], database, stopOnError) : this.runQuery(argv[argv.indexOf("-Q") + 1].replace(/^SET NOCOUNT ON; /, ""), database);
  }

  private runScript(path: string, database: string, stopOnError: boolean): ExecReply {
    this.scriptRuns.push({ path, database, stopOnError });

    const folder = path.slice(0, path.indexOf("/", "/tmp/sql-load-".length));
    const text = this.staged.get(folder)?.[path.slice(folder.length + 1)];
    const tables = this.databases.get(database);

    if (text === undefined || !FOLDER_PATTERN.test(folder)) {
      return { exitCode: 1, stderr: `Sqlcmd: Error: Cannot open input file ${path}` };
    }

    return tables ? this.applyScript(text, tables, stopOnError) : { exitCode: 1, stdout: `Msg 4060, Level 11, State 1, Server x, Line 1\nCannot open database "${database}"` };
  }

  private applyScript(text: string, tables: Tables, stopOnError: boolean): ExecReply {
    const lines = text.split("\n");
    const firstFailure = lines.findIndex((line) => line.startsWith("FAIL "));
    const stopped = stopOnError && firstFailure >= 0;
    const executed = stopped ? lines.slice(0, firstFailure + 1) : lines;
    const output = executed.filter((line) => line.startsWith("FAIL ")).map((line) => line.slice("FAIL ".length).replaceAll("\\n", "\n"));

    executed.forEach((line) => applyLine(line, tables));

    return { exitCode: stopped ? 1 : 0, stdout: output.join("\n") };
  }

  private runQuery(sql: string, database: string): ExecReply {
    this.statements.push(sql);

    const handlers: [RegExp, (match: RegExpMatchArray) => ExecReply][] = [
      [/^SELECT 1$/, () => ({ stdout: "1" })],
      [/^ALTER DATABASE \[[^\]]+\] SET MULTI_USER WITH ROLLBACK IMMEDIATE$/, () => ({})],
      [/^SELECT COUNT\(\*\) FROM sys\.databases WHERE name = N'(.+)'$/, (match) => ({ stdout: this.databases.has(match[1]) ? "1" : "0" })],
      [/^SELECT COUNT\(\*\) FROM sys\.tables$/, () => ({ stdout: String(this.databases.get(database)?.size ?? 0) })],
      [/^CREATE DATABASE \[(.+)\]$/, (match) => this.createDatabase(match[1])],
      [/DROP DATABASE \[(.+)\]$/, (match) => this.dropDatabase(match[1])],
      [/^BACKUP DATABASE \[(.+?)\] TO DISK = N'(.+?)' /, (match) => this.backup(match[1], match[2])],
      [/^RESTORE FILELISTONLY FROM DISK = N'(.+)'$/, () => ({ stdout: "data|/var/opt/mssql/data/a.mdf|D|1\nlog|/var/opt/mssql/data/a.ldf|L|1\n" })],
      [/RESTORE DATABASE \[(.+?)\] FROM DISK = N'(.+?)' WITH (.+?)(; ALTER|$)/, (match) => this.restore(match[1], match[2])],
      [/sys\.partitions/, () => ({ stdout: [...(this.databases.get(database) ?? [])].map(([table, rows]) => `${table}|${rows}\n`).join("") })],
      [/COUNT_BIG\(\*\)/, () => this.exactCounts(sql, database)],
    ];
    const handler = handlers.find(([pattern]) => pattern.test(sql));

    return handler ? handler[1](sql.match(handler[0]) as RegExpMatchArray) : { exitCode: 1, stdout: `Msg 102, Level 15, State 1, Server x, Line 1\nIncorrect syntax near '${sql.slice(0, 30)}'.` };
  }

  private createDatabase(name: string): ExecReply {
    this.databases.set(name, new Map());

    return {};
  }

  private dropDatabase(name: string): ExecReply {
    this.databases.delete(name);

    return {};
  }

  private backup(database: string, path: string): ExecReply {
    const tables = this.databases.get(database);

    if (this.backupError) {
      return { exitCode: 1, stdout: `Msg 3201, Level 16, State 1, Server x, Line 1\n${this.backupError}` };
    }

    if (!tables) {
      return { exitCode: 1, stdout: `Msg 4060, Level 11, State 1, Server x, Line 1\nCannot open database "${database}"` };
    }

    this.backupFiles.set(path, { database, tables: new Map(tables) });

    return {};
  }

  private restore(database: string, path: string): ExecReply {
    const file = this.backupFiles.get(path);

    if (this.restoreError || !file) {
      return { exitCode: 1, stdout: `Msg 3201, Level 16, State 2, Server x, Line 1\n${this.restoreError ?? "Cannot open backup device"}` };
    }

    this.databases.set(database, new Map(file.tables));

    return {};
  }

  private exactCounts(sql: string, database: string): ExecReply {
    const tables = this.databases.get(database) ?? new Map();
    const wanted = [...sql.matchAll(/SELECT N'(.+?)', COUNT_BIG/g)].map((match) => match[1]);
    const missing = wanted.find((table) => !tables.has(table));

    if (missing) {
      return { exitCode: 1, stdout: `Msg 208, Level 16, State 1, Server x, Line 1\nInvalid object name '${missing}'.` };
    }

    return { stdout: wanted.map((table) => `${table}|${tables.get(table)}\n`).join("") };
  }
}

function applyLine(line: string, tables: Tables): void {
  const [word, table, count] = line.split(" ");

  if (word === "TABLE") {
    tables.set(table, 0);
  }

  if (word === "ROWS") {
    tables.set(table, (tables.get(table) ?? 0) + Number(count));
  }
}
