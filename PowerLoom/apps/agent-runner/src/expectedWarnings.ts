import type { EventEmitter } from "node:events";

// The Claude SDK warns at every run that canUseTool is not asked for the tools in allowedTools. That is the design: the run's tools are
// allowed by name, and canUseTool only answers what is left over (the unattended fallback), so the warning is no problem. Node prints it
// with console.error, which the error log captures: every run added an error nobody can act on, and logs_read never held "no new errors".
const EXPECTED_WARNING_CODES: ReadonlySet<string> = new Set(["CLAUDE_SDK_CAN_USE_TOOL_SHADOWED"]);

type WarningListener = (warning: Error) => void;

// Replaces Node's own warning printer with one that passes every warning on to it except the expected ones: those are told once, at info
// level (not an error), and then ignored.
export function installExpectedWarningFilter(target: EventEmitter = process, info: (message: string) => void = console.info): void {
  const printers = target.listeners("warning") as WarningListener[];
  const told = new Set<string>();

  target.removeAllListeners("warning");
  target.on("warning", (warning: Error) => {
    const code = (warning as { code?: string }).code;

    if (code === undefined || !EXPECTED_WARNING_CODES.has(code)) {
      printers.forEach((print) => print(warning));

      return;
    }

    tellOnce(code, told, info);
  });
}

function tellOnce(code: string, told: Set<string>, info: (message: string) => void): void {
  if (told.has(code)) {
    return;
  }

  told.add(code);
  info(`${code}: the tools a run allows by name skip the permission callback, by design (told once; the SDK repeats it at every run).`);
}
