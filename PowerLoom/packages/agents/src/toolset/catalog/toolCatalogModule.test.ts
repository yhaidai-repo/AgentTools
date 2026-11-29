import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { catalogTools } from "./catalogTools";
import { chatTools, everyTool } from "./everyTool";
import { TOOL_CATALOG_FILE, toolCatalogModule } from "./toolCatalogModule";

const AGENTS_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

const catalog = catalogTools();

describe("the tool catalog in core", () => {
  it("matches the tool definitions; after changing one, run npm run tool-catalog -w @powerloom/agents", async () => {
    const written = await readFile(new URL(TOOL_CATALOG_FILE, `file:///${AGENTS_ROOT.replace(/\\/g, "/")}`), "utf8");
    const expected = toolCatalogModule(await catalog);

    assert.equal(written.replace(/\r\n/g, "\n"), expected.replace(/\r\n/g, "\n"));
    assert.match(written, /"name":"execution_budget".*"annotations":\{"readOnly":true,"destructive":false\}/);
  });

  it("has every tool a run with every integration and writer granted, and a chat, can be given", async () => {
    const names = new Set((await catalog).map((tool) => tool.name));
    const chat = new Map((await catalog).map((tool) => [tool.name, tool.chatGrants]));

    assert.deepEqual((await everyTool()).filter((tool) => !names.has(tool.name)).map((tool) => tool.name), []);
    assert.deepEqual(chatTools().filter((tool) => chat.get(tool.name) === null).map((tool) => tool.name), []);
  });

  it("knows the effect of a reader, a writer and a destructive tool", async () => {
    const effects = new Map((await catalog).map((tool) => [tool.name, tool.annotations]));

    assert.deepEqual([effects.get("read_note"), effects.get("write_note"), effects.get("github_delete_file")], [{ readOnly: true }, { readOnly: false }, { destructive: true }]);
  });

  it("says what gives each kind of tool: every agent, one grant, either of two, both of two, and chats only", async () => {
    const grants = new Map((await catalog).map((tool) => [tool.name, [tool.grants, tool.chatGrants]]));

    assert.deepEqual(grants.get("write_result"), [[], null]);
    assert.deepEqual(grants.get("read_file"), [["readRepos"], null]);
    assert.deepEqual(grants.get("sql_query"), [["localSql", "readSql"], ["localSql", "readSql"]]);
    assert.deepEqual(grants.get("access_list"), [null, []]);
    assert.deepEqual(grants.get("mongo_seed"), [["localMongo+readMongo"], ["localMongo+readMongo"]]);
    assert.deepEqual(grants.get("hand_off"), [["notOnlyGranted"], null]);
    assert.deepEqual(grants.get("fetch_document"), [["webAccess+notOnlyGranted"], null]);
    assert.deepEqual(grants.get("task_create"), [["canAssign"], []]);
  });
});
