import { realpath } from "node:fs/promises";
import { relative, resolve } from "node:path";
import type { ToolPolicyCall } from "../../models/ToolPolicyCall";
import type { OwnToolResultScope } from "./models/OwnToolResultScope";

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_SEGMENT = String.raw`[A-Za-z0-9_-]+`;
// The CLI's own name for a saved result; a name that spells a secrets file is not one.
const RESULT_FILE = String.raw`(?!secrets\.)[A-Za-z0-9_-]+\.(?:txt|json)`;

/** True when a Read or Grep targets exactly one file the Claude CLI saved for an oversized result of this run's own session:
 *  `<config dir>/projects/<project>/<session id>/tool-results/<file>`. Anything else (another tool, another session, another
 *  file of the session folder, a `..`, an encoded or backslash separator, a link that leads elsewhere) is not. */
export async function isOwnToolResult(call: ToolPolicyCall, scope: OwnToolResultScope): Promise<boolean> {
  const target = singleTarget(call);

  if (target === null || !isPlainPath(target) || !SESSION_ID.test(scope.sessionId)) {
    return false;
  }

  const configDir = scope.configDir.replace(/\/+$/, "");

  return resultPattern(configDir, scope.sessionId).test(target) && (await isWithoutLinks(configDir, target));
}

function singleTarget(call: ToolPolicyCall): string | null {
  const input = (call.input ?? {}) as Record<string, unknown>;

  if (call.name === "Read") {
    return textOf(input.file_path);
  }

  return call.name === "Grep" && !textOf(input.glob) ? textOf(input.path) : null;
}

function textOf(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function isPlainPath(target: string): boolean {
  return !/[\\%\0\r\n]|\.\.|\/\//.test(target);
}

function resultPattern(configDir: string, sessionId: string): RegExp {
  const root = configDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  return new RegExp(`^${root}/projects/${PROJECT_SEGMENT}/${sessionId}/tool-results/${RESULT_FILE}$`, "i");
}

async function isWithoutLinks(configDir: string, target: string): Promise<boolean> {
  try {
    const [realRoot, realTarget] = await Promise.all([realpath(configDir), realpath(target)]);

    return resolve(realTarget) === resolve(realRoot, relative(resolve(configDir), resolve(target)));
  } catch {
    return false;
  }
}
