import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customizationLookCommand, parseCustomizationLook } from "./customizationLook";

const ROOT = "/repo-cache/.worktrees/team/app/feature-1";
const RUN_REPO = "/repo-cache/.runs/team/app/7";

describe("customizationLookCommand", () => {
  const command = customizationLookCommand(ROOT, RUN_REPO);

  it("lists the processes, then the folders, then the processes again, in that order", () => {
    const first = command.indexOf("echo '#PROCESSES'");
    const folders = command.indexOf("echo '#FOLDERS'");
    const last = command.lastIndexOf("echo '#PROCESSES'");

    assert.ok(first >= 0 && first < folders && folders < last, command);
    assert.equal(command.match(/^leftover$/gm)?.length, 2);
  });

  it("looks below the worktree, pruning the top-level folders, and anywhere in the run's git dir", () => {
    assert.match(command, new RegExp(`find '${ROOT}' .*-path '${ROOT}'/\\.git -o -path '${ROOT}'/\\.claude -o -path '${ROOT}'/\\.codex -o -path '${ROOT}'/\\.agents .*-prune`));
    assert.match(command, new RegExp(`find '${RUN_REPO}' .*-iname \\.claude -o -iname \\.codex -o -iname \\.agents`));
    assert.doesNotMatch(customizationLookCommand(ROOT, null), /\.runs/);
  });

  it("prints names NUL-separated and turns a newline in a name into a ?, so no name can pass for a marker line", () => {
    assert.ok(command.includes("-print0"));
    assert.ok(command.includes("| tr '\\0\\n' '\\n?' |"), command);
  });

  it("spares PID 1, the container's main process, and its own group and ancestors, and fails when it cannot find the main process", () => {
    assert.match(command, /keep=' 1 '/);
    assert.match(command, /sort -n \| head -n 1/);
    assert.match(command, /no main process found" >&2; exit 3/);
  });
});

describe("parseCustomizationLook", () => {
  it("reads the folders of the folder section and the processes of both listings, once each", () => {
    const look = parseCustomizationLook(["#PROCESSES", "412 sh hop.sh", "#FOLDERS", `${ROOT}/web/.claude`, `${RUN_REPO}/x/.agents`, "#PROCESSES", "412 sh hop.sh", "413 sleep 3", ""].join("\n"));

    assert.deepEqual(look.folders, [`${ROOT}/web/.claude`, `${RUN_REPO}/x/.agents`]);
    assert.deepEqual(look.processes, ["412 sh hop.sh", "413 sleep 3"]);
  });

  it("is empty for an empty look", () => {
    assert.deepEqual(parseCustomizationLook("#PROCESSES\n#FOLDERS\n#PROCESSES\n"), { folders: [], processes: [] });
  });
});
