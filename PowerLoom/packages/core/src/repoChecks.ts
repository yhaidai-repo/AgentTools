import { z } from "zod";
import type { RepoCheck } from "./models/RepoCheck";
import { repoCommandInput } from "./repoCommands";

const MAX_CHECKS = 10;
const CHECK_NAME = /^\w[\w .-]{0,39}$/;
const FILES_PLACEHOLDER = "{files}";
// A quote on either side of {files} would make the whole list one argument.
const QUOTED_FILES = /["']\{files\}|\{files\}["']/;
// What is left of a command once {files} is taken out: {file} (a typo), an unterminated {files, {}, {anything}.
const OTHER_BRACE_TOKEN = /\{\w*\}|\{\w+/;
// A shell started with -c (or eval) reads its argument as a script: a file name in it would be parsed as shell, whatever quotes the engine puts round it.
const SHELL_SCRIPT = /(^|[\s/])(?:(?:ba|z|da|k)?sh|pwsh|powershell)\s+(?:-\S+\s+)*-(?:\S*c|command)\b|\beval\b/i;
const IN_QUOTES_OR_SCRIPT = "write {files} outside quotes and outside a sh -c or eval script: each changed path is passed as an argument of its own";

interface QuoteState {
  quote: "'" | '"' | null;
  escaped: boolean;
}

/** Why `{files}` is used wrongly in a check command, or null: at most once, bare (the engine passes each changed path as an argument of its own), and no other {…} token. */
export function filesPlaceholderProblem(command: string): string | null {
  const uses = command.split(FILES_PLACEHOLDER).length - 1;

  if (uses > 1) {
    return "{files} may appear once";
  }

  if (QUOTED_FILES.test(command) || isInsideQuotes(command.slice(0, command.indexOf(FILES_PLACEHOLDER))) || SHELL_SCRIPT.test(command)) {
    return IN_QUOTES_OR_SCRIPT;
  }

  return OTHER_BRACE_TOKEN.test(command.replace(FILES_PLACEHOLDER, "")) ? "the only {…} token a check knows is {files}" : null;
}

function isInsideQuotes(textBefore: string): boolean {
  return [...textBefore].reduce(nextQuoteState, { quote: null, escaped: false } as QuoteState).quote !== null;
}

// A backslash escapes the next character except inside single quotes; a quote opens when none is open and closes with its own kind.
function nextQuoteState(state: QuoteState, character: string): QuoteState {
  if (state.escaped) {
    return { quote: state.quote, escaped: false };
  }

  if (character === "\\" && state.quote !== "'") {
    return { quote: state.quote, escaped: true };
  }

  if (state.quote === null && (character === "'" || character === '"')) {
    return { quote: character, escaped: false };
  }

  return { quote: state.quote === character ? null : state.quote, escaped: false };
}

/** One check as input: a short name and a command the sandbox would route (it may carry `{files}`). */
export const repoCheckInput = z.object({
  name: z.string().trim().regex(CHECK_NAME, "a check's name is up to 40 letters, digits, spaces, dots and dashes"),
  command: repoCommandInput.refine((command) => command.length > 0, "a check needs a command").superRefine((command, context) => {
    const problem = filesPlaceholderProblem(command);

    if (problem) {
      context.addIssue({ code: "custom", message: problem });
    }
  }),
});

export const repoChecksInput = z.array(repoCheckInput).max(MAX_CHECKS).superRefine((checks, context) => {
  const names = checks.map((check) => check.name.toLowerCase());

  if (new Set(names).size !== names.length) {
    context.addIssue({ code: "custom", message: "each check needs its own name" });
  }
});

/** The Settings text of a repo's checks: one `name: command` per line. */
export function checksText(checks: RepoCheck[]): string {
  return checks.map((check) => `${check.name}: ${check.command}`).join("\n");
}

/** The checks a Settings text lists, or the first line that isn't `name: command`. */
export function parseChecksText(text: string): { checks: RepoCheck[] } | { error: string } {
  const lines = text.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);
  const unreadable = lines.find((line) => line.indexOf(":") < 1);

  return unreadable === undefined ? { checks: lines.map(checkOfLine) } : { error: `"${unreadable}" is not "name: command"` };
}

function checkOfLine(line: string): RepoCheck {
  const colon = line.indexOf(":");

  return { name: line.slice(0, colon).trim(), command: line.slice(colon + 1).trim() };
}
