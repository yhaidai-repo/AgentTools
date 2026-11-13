import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { gsdExtensions, removeGsdExtensions, sweepGsdExtensions } from "./gsdExtensions";
import { parseSubagent } from "./subagentFile";

const roots: string[] = [];
const AGENT = ["---", "name: gsd-executor", "description: Executes plans: atomically", "tools: Read, Write, Edit, Bash, mcp__context7__*", "color: yellow", "# hooks:", "#   PostToolUse:", "---", "", "You are the executor.", ""].join("\n");

function worktree(): string {
  const root = mkdtempSync(join(tmpdir(), "gsd-ext-"));

  roots.push(root);

  const claude = join(root, "w", ".claude");

  mkdirSync(join(claude, "commands"), { recursive: true });
  mkdirSync(join(claude, "agents"), { recursive: true });
  writeFileSync(join(claude, "commands", "gsd-plan-phase.md"), "---\nname: gsd-plan-phase\n---\nPlan.\n");
  writeFileSync(join(claude, "commands", "notes.txt"), "not a command");
  writeFileSync(join(claude, "agents", "gsd-executor.md"), AGENT);
  writeFileSync(join(claude, "agents", "broken.md"), "no front matter");
  writeFileSync(join(claude, "settings.local.json"), JSON.stringify({ hooks: { PreToolUse: [] }, permissions: { allow: ["Read(.planning/*)"] } }));

  return join(root, "w");
}

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("gsdExtensions", () => {
  it("gives a plugin of GSD's plain command files, its sub-agents by name and the installer's settings", async () => {
    const tree = worktree();
    const root = mkdtempSync(join(tmpdir(), "gsd-plugins-"));

    roots.push(root);

    const extensions = await gsdExtensions(tree, root);
    const [plugin] = extensions.plugins;

    assert.equal(JSON.parse(readFileSync(join(plugin, ".claude-plugin", "plugin.json"), "utf8")).name, "gsd");
    assert.deepEqual(readdirSync(join(plugin, "commands")), ["gsd-plan-phase.md"]);
    assert.deepEqual(Object.keys(extensions.agents), ["gsd-executor"]);
    assert.deepEqual(extensions.agents["gsd-executor"].tools, ["Read", "Write", "Edit", "Bash", "mcp__context7__*"]);
    assert.deepEqual(extensions.settings.permissions, { allow: ["Read(.planning/*)"] });

    await removeGsdExtensions(extensions);

    assert.equal(existsSync(plugin), false);
  });

  it("copies no link: a command file that is a link to something outside is left out", { skip: process.platform === "win32" ? "links" : false }, async () => {
    const tree = worktree();
    const outside = join(tree, "..", "outside.md");
    const root = mkdtempSync(join(tmpdir(), "gsd-plugins-"));

    roots.push(root);
    writeFileSync(outside, "outside");
    symlinkSync(outside, join(tree, ".claude", "commands", "gsd-link.md"));

    const extensions = await gsdExtensions(tree, root);

    assert.deepEqual(readdirSync(join(extensions.plugins[0], "commands")), ["gsd-plan-phase.md"]);
  });

  it("gives no agent whose tools can't be read, and says so", async () => {
    const tree = worktree();
    const root = mkdtempSync(join(tmpdir(), "gsd-plugins-"));
    const warnings: string[] = [];
    const warn = console.warn;

    roots.push(root);
    writeFileSync(join(tree, ".claude", "agents", "gsd-open.md"), "---\nname: gsd-open\ndescription: d\n---\nbody\n");
    console.warn = (line: string) => { warnings.push(line); };

    try {
      assert.deepEqual(Object.keys((await gsdExtensions(tree, root)).agents), ["gsd-executor"]);
    } finally {
      console.warn = warn;
    }

    assert.match(warnings.join("\n"), /gsd-open\.md is not given to the run: gsd-open: its tools can't be read/);
  });

  it("sweeps the plugin folders of runs that are gone, and only those older than the age it is given", async () => {
    const root = mkdtempSync(join(tmpdir(), "gsd-sweep-"));

    roots.push(root);
    mkdirSync(join(root, "powerloom-gsd-plugin-old"));
    mkdirSync(join(root, "powerloom-gsd-plugin-new"));
    mkdirSync(join(root, "other-folder"));
    utimesSync(join(root, "powerloom-gsd-plugin-old"), new Date(Date.now() - 7_200_000), new Date(Date.now() - 7_200_000));

    assert.equal(await sweepGsdExtensions(root, 3_600_000), 1);
    assert.deepEqual(readdirSync(root).sort(), ["other-folder", "powerloom-gsd-plugin-new"]);
  });

  it("is empty-handed for a worktree with no install: no settings, no agents", async () => {
    const root = mkdtempSync(join(tmpdir(), "gsd-empty-"));

    roots.push(root);
    mkdirSync(join(root, "w"));

    const extensions = await gsdExtensions(join(root, "w"), root);

    assert.deepEqual([extensions.agents, extensions.settings], [{}, {}]);
  });
});

describe("parseSubagent", () => {
  const LIST_FORM = ["---", "name: gsd-security-auditor", "description: Verifies threat mitigations", "tools:", "  - Read", "  - Bash", "  - Glob", "color: red", "---", "", "You audit.", ""].join("\n");

  it("reads name, description and a comma list of tools, keeps the body as the prompt, and takes nothing else of the front matter (no hooks)", () => {
    const parsed = parseSubagent(AGENT);

    assert.ok(parsed.found);
    assert.equal(parsed.name, "gsd-executor");
    assert.equal(parsed.definition.description, "Executes plans: atomically");
    assert.equal(parsed.definition.prompt, "You are the executor.");
    assert.deepEqual(parsed.definition.tools, ["Read", "Write", "Edit", "Bash", "mcp__context7__*"]);
    assert.equal(Object.keys(parsed.definition).includes("hooks"), false);
  });

  it("reads tools given as a YAML list, as a [a, b] list and with quotes, so no such agent gets every tool of the run", () => {
    const flow = ["---", "name: a", "description: d", 'tools: ["Read", Grep]', "---", "body"].join("\n");
    const parsedList = parseSubagent(LIST_FORM);

    assert.ok(parsedList.found);
    assert.deepEqual(parsedList.definition.tools, ["Read", "Bash", "Glob"]);

    const parsedFlow = parseSubagent(flow);

    assert.ok(parsedFlow.found);
    assert.deepEqual(parsedFlow.definition.tools, ["Read", "Grep"]);
  });

  it("keeps disallowedTools in either form", () => {
    const withBoth = ["---", "name: a", "description: d", "tools: Read, Bash", "disallowedTools:", "  - Bash", "---", "body"].join("\n");
    const inline = ["---", "name: a", "description: d", "tools: Read", "disallowedTools: Write, Edit", "---", "body"].join("\n");

    assert.deepEqual((parseSubagent(withBoth) as { definition: { disallowedTools: string[] } }).definition.disallowedTools, ["Bash"]);
    assert.deepEqual((parseSubagent(inline) as { definition: { disallowedTools: string[] } }).definition.disallowedTools, ["Write", "Edit"]);
  });

  it("does not give an agent whose tools can't be read: none listed, an empty key, or empty disallowedTools", () => {
    for (const lines of [["name: a", "description: d"], ["name: a", "description: d", "tools:"], ["name: a", "description: d", "tools: Read", "disallowedTools:"]]) {
      const parsed = parseSubagent(["---", ...lines, "---", "body"].join("\n"));

      assert.equal(parsed.found, false, lines.join(" | "));
      assert.match(parsed.found ? "" : parsed.reason, /tools can't be read/);
    }
  });

  it("refuses a file with no front matter, no name, no description or no body", () => {
    for (const text of ["plain", "---\ndescription: d\n---\nbody", "---\nname: a\n---\nbody", "---\nname: a\ndescription: d\ntools: Read\n---\n"]) {
      assert.equal(parseSubagent(text).found, false, text);
    }
  });

  it("reads a Windows file the same", () => {
    const parsed = parseSubagent(AGENT.replace(/\n/g, "\r\n"));

    assert.ok(parsed.found);
    assert.equal(parsed.name, "gsd-executor");
  });
});
