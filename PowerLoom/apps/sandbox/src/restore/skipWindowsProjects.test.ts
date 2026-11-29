import assert from "node:assert/strict";
import { test } from "node:test";
import type { RestoreStepResult } from "@powerloom/sandbox";
import type { RanStep } from "../models/RanStep";
import type { RestoreStep } from "../models/RestoreStep";
import { runSkippingWindowsProjects } from "./skipWindowsProjects";

const NETSDK1100 = "error NETSDK1100: To build a project targeting Windows on this operating system, set the EnableWindowsTargeting property to true. [/work/app/Win/Win.csproj]";
const NO_PACK = "/work/app/Lib/Lib.csproj : error NU1101: Unable to find package Microsoft.WindowsDesktop.App.Ref. No packages exist with this id. [/work/app/App.sln]";
const NU1101 = "/work/app/Lib/Lib.csproj : error NU1101: Unable to find package Polly. [/work/app/App.sln]";
const NOTE = "needs Windows (NETSDK1100): Win/Win.csproj. This Linux sandbox can't build it or a project that references it; build the other projects by name.";

function restoreOf(target: string, ...extra: string[]): RestoreStep {
  return { label: `dotnet restore ${target}`, ecosystem: "dotnet", argv: ["dotnet", "restore", target, ...extra], cwd: "/work/app" };
}

// Answers each run with the next output: a failure when it holds an error, else success.
function runner(...outputs: string[]) {
  const ran: string[] = [];
  const run = (step: RestoreStep): Promise<RanStep> => {
    const output = outputs[ran.length];
    const result: RestoreStepResult = { label: step.label, exitCode: output.includes("error") ? 1 : 0, durationMs: 1000, output };

    ran.push(step.argv.slice(2).join(" "));

    return Promise.resolve({ result, notes: [] });
  };

  return { ran, run };
}

test("a Windows-only project makes the step run once more with Windows targeting, and is named", async () => {
  const { ran, run } = runner(`${NETSDK1100}\n${NETSDK1100}`, "Restored");

  const step = await runSkippingWindowsProjects(restoreOf("App.sln", "--locked-mode"), run);

  assert.deepEqual(ran, ["App.sln --locked-mode", "App.sln --locked-mode -p:EnableWindowsTargeting=true"]);
  assert.equal(step.result.label, "dotnet restore App.sln (with Windows targeting)");
  assert.equal(step.result.exitCode, 0);
  assert.equal(step.result.durationMs, 2000);
  assert.deepEqual(step.notes, [NOTE]);
});

test("sources without the Windows packs don't fail the step", async () => {
  const { run } = runner(NETSDK1100, NO_PACK);

  const step = await runSkippingWindowsProjects(restoreOf("App.sln"), run);

  assert.equal(step.result.exitCode, 0);
  assert.match(step.notes[0], /lack the Windows packs/);
});

test("another error still fails the step, also beside a missing Windows pack or in a cut output", async () => {
  const other = runner(NETSDK1100, `${NO_PACK}\n${NU1101}`);
  const cut = runner(NETSDK1100, `${NO_PACK}\n\n[… 10 characters cut]\n\n${NO_PACK}`);

  const failed = await runSkippingWindowsProjects(restoreOf("App.sln"), other.run);
  const hidden = await runSkippingWindowsProjects(restoreOf("App.sln"), cut.run);

  assert.deepEqual([failed.result.exitCode, hidden.result.exitCode], [1, 1]);
  assert.equal(failed.result.output, `${NO_PACK}\n${NU1101}`);
});

test("a success, another failure and the repo's own commands are left as they ran", async () => {
  const { ran, run } = runner("Restored", NU1101, NETSDK1100);
  const own: RestoreStep = { label: "make deps", ecosystem: "repo", argv: ["bash", "-lc", "make deps"], cwd: "/work/app" };

  const fine = await runSkippingWindowsProjects(restoreOf("App.sln"), run);
  const failed = await runSkippingWindowsProjects(restoreOf("Other.sln"), run);
  const command = await runSkippingWindowsProjects(own, run);

  assert.deepEqual([fine.result.exitCode, failed.result.exitCode, command.result.exitCode, ran.length], [0, 1, 1, 3]);
  assert.deepEqual(command.notes, []);
});
