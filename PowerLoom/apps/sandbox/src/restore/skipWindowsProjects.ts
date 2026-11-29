import { posix } from "node:path";
import type { RestoreStepResult } from "@powerloom/sandbox";
import type { RanStep } from "../models/RanStep";
import type { RestoreStep } from "../models/RestoreStep";
import type { RunStep } from "../models/RunStep";

// The SDK's "set the EnableWindowsTargeting property": a Windows target framework, WPF or Windows Forms on Linux.
const NEEDS_WINDOWS = /\bNETSDK1100\b/;
const WINDOWS_PROJECT = /\bNETSDK1100\b[^\n]*\[([^\]\n:]+)[^\]\n]*\]/g;
const WINDOWS_TARGETING = "-p:EnableWindowsTargeting=true";
const ERROR_LINE = /\berror [A-Z]+\d+:/;
// The targeting and runtime packs only a Windows target downloads.
const WINDOWS_PACK = /\bMicrosoft\.(WindowsDesktop\.App|Windows\.SDK\.NET)\./;
const CUT_OUTPUT = /characters cut/;

/**
 * Runs a step; a `dotnet restore` that fails because a project needs Windows runs once more with Windows targeting on, so
 * one such project doesn't leave the whole solution unrestored. The property applies to every project of the step, which
 * then needs the Windows packs: when the sources lack them, NuGet still installs every other package, so a restore whose
 * only errors are those packs counts as done.
 */
export async function runSkippingWindowsProjects(step: RestoreStep, run: RunStep): Promise<RanStep> {
  const first = await run(step);

  if (!isDotnetRestore(step) || !failedOnWindowsProject(first.result)) {
    return first;
  }

  const targeted = await run({ ...step, argv: [...step.argv, WINDOWS_TARGETING] });

  return outcomeOf(step, first, targeted);
}

function isDotnetRestore(step: RestoreStep): boolean {
  const [command, verb] = step.argv;

  return step.ecosystem === "dotnet" && command === "dotnet" && verb === "restore";
}

function failedOnWindowsProject(result: RestoreStepResult): boolean {
  return result.exitCode !== 0 && NEEDS_WINDOWS.test(result.output);
}

function outcomeOf(step: RestoreStep, first: RanStep, targeted: RanStep): RanStep {
  const lacksOnlyPacks = failedOnlyOnWindowsPacks(targeted.result);
  const result = {
    ...targeted.result,
    label: `${step.label} (with Windows targeting)`,
    exitCode: lacksOnlyPacks ? 0 : targeted.result.exitCode,
    durationMs: first.result.durationMs + targeted.result.durationMs,
  };
  const notes = [...first.notes, ...targeted.notes, windowsNote(step, first.result, lacksOnlyPacks)];

  return { result, notes: [...new Set(notes)] };
}

// A cut output may hide another error, so it never counts.
function failedOnlyOnWindowsPacks(result: RestoreStepResult): boolean {
  if (result.exitCode === 0 || CUT_OUTPUT.test(result.output)) {
    return false;
  }

  const errors = result.output.split("\n").filter((line) => ERROR_LINE.test(line));

  return errors.length > 0 && errors.every((line) => WINDOWS_PACK.test(line));
}

function windowsNote(step: RestoreStep, first: RestoreStepResult, lacksOnlyPacks: boolean): string {
  const names = [...first.output.matchAll(WINDOWS_PROJECT)].map((match) => posix.relative(step.cwd, match[1].trim()));
  const projects = [...new Set(names)].join(", ") || "a project";
  const packs = lacksOnlyPacks ? " The package sources lack the Windows packs; the other packages were restored." : "";

  return `needs Windows (NETSDK1100): ${projects}. This Linux sandbox can't build it or a project that references it; build the other projects by name.${packs}`;
}
