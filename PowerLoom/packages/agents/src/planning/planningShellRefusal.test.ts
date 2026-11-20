import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyCall } from "@agenttools/runtime";
import { planningShellRefusal } from "./planningShellRefusal";

function bash(command: string): ToolPolicyCall {
  return { callId: "c1", name: "Bash", input: { command }, taskId: "t1", agentType: "gsd-planner" };
}

describe("planningShellRefusal", () => {
  it("refuses builds, tests and toolchain probes in any segment of a command", () => {
    const probes = [
      "cd /tmp/probe && dotnet build",
      "which dotnet && dotnet --version",
      "set -e; mkdir -p /tmp/x && cd /tmp/x && DOTNET_EnableWriteXorExecute=0 timeout 120 dotnet test --no-build 2>&1 | tail -30",
      "(cd /tmp/check && deno run --cached-only main.ts)",
      "/usr/bin/dotnet exec bin/Debug/net9.0/probe.dll",
      "npm --prefix web run build",
      '"dotnet" build',
      "'npm' test",
      "npm.cmd test",
      '"C:\\Program Files\\dotnet\\dotnet.exe" build',
      "./gradlew build",
      "./mvnw.cmd test",
    ];

    for (const command of probes) {
      assert.equal(planningShellRefusal(bash(command))?.allow, false, command);
    }

    assert.match(planningShellRefusal(bash("dotnet build"))?.reason ?? "", /doesn't build, test or run dotnet.*workflow\.build_command, workflow\.test_command/);
  });

  it("keeps reading, git, GSD's node tool and file edits open", () => {
    const reads = [
      "git show 0a1b2c3:src/Orders/OrderArchiver.cs | head -80",
      "git grep -n \"dotnet build\" -- '*.yml'",
      "grep -rn npm package.json",
      "node .claude/gsd-core/bin/gsd-tools.cjs planning inspect",
      "ls /packages/nuget | grep -i azure",
      "cat > .planning/notes.md <<EOF\nmake sure the build passes\ndotnet build is slow\nEOF",
    ];

    for (const command of reads) {
      assert.equal(planningShellRefusal(bash(command)), null, command);
    }

    assert.equal(planningShellRefusal({ ...bash("dotnet build"), name: "Read", input: { file_path: "a.cs" } }), null);
  });
});
