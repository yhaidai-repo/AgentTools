import { execFile } from "node:child_process";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { mcpConfigOf, secretsFileText } from "./mcpLaunch";

const TRACES_FOLDER = "traces";
const TRACE_ZIP = "trace.zip";
const SCREENSHOT = /[.](png|jpe?g|webp)$/i;
const run = promisify(execFile);

export interface CaseSettings {
  dir: string;
  configFile: string;
  secretsFile: string | null;
}

// The case's MCP config (its proxy pass and time zone) and secrets file live outside the recordings, in a folder removed at close.
export async function writeCaseSettings(root: string, owner: string, proxyServer: string, pass: string, timeZone: string, redact: string[]): Promise<CaseSettings> {
  const dir = join(root, owner);
  const configFile = join(dir, "mcp-config.json");
  const secretsFile = redact.length > 0 ? join(dir, "mcp-secrets.env") : null;

  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(configFile, JSON.stringify(mcpConfigOf(proxyServer, pass, timeZone)), { mode: 0o600 });

  if (secretsFile) {
    await writeFile(secretsFile, secretsFileText(redact), { mode: 0o600 });
  }

  return { dir, configFile, secretsFile };
}

export async function removeCaseSettings(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true });
}

// The trace folder becomes trace.zip for the trace viewer; without `zip` (a test machine) the folder stays.
export async function zipTrace(folder: string): Promise<void> {
  const traces = join(folder, TRACES_FOLDER);

  if (!(await exists(traces))) {
    return;
  }

  try {
    await run("zip", ["-qr", join("..", TRACE_ZIP), "."], { cwd: traces });
    await rm(traces, { recursive: true, force: true });
  } catch (error) {
    console.error(`zipping the trace of ${folder} failed: ${(error as Error).message}`);
  }
}

// The case's screenshots, wherever the agent saved them in its folder; the video and the trace stay.
export async function removeScreenshots(folder: string): Promise<void> {
  const screenshots = (await filesUnder(folder)).filter((file) => SCREENSHOT.test(file));

  await Promise.all(screenshots.map((file) => rm(file, { force: true })));
}

// Every file under a folder, as forward-slash paths, sorted.
export async function filesUnder(folder: string): Promise<string[]> {
  if (!(await exists(folder))) {
    return [];
  }

  const entries = await readdir(folder, { recursive: true, withFileTypes: true });

  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).replace(/\\/g, "/")).sort();
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(() => true, () => false);
}
