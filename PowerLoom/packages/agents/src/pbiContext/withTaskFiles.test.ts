import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { defineTool } from "@agenttools/runtime";
import type { AgentDeps } from "../models/AgentDeps";
import type { AgentRunInfo } from "../models/AgentRunInfo";
import type { AgentRunInput } from "../models/AgentRunInput";
import { filesSinceBlock, withTaskFiles } from "./withTaskFiles";

type AttachmentRow = { id: number; fileName: string; sourceUrl: string | null; itemId: string | null; textChars: number | null };

// Answers the one attachments query (select … from … where … orderBy) with the given rows.
function depsWith(rows: AttachmentRow[]): AgentDeps {
  const query = { from: () => query, where: () => query, orderBy: async () => rows };
  const db = { select: () => query } as unknown as PowerLoomDb;

  return { db, vaultRoot: "" } as AgentDeps;
}

function info(pbiId: number | null, itemId?: string): AgentRunInfo {
  return { stage: "research", pbiId, itemId, labels: {} as AgentRunInfo["labels"], model: {} as AgentRunInfo["model"], promptVersion: "1" };
}

function input(toolNames: string[] = []): AgentRunInput {
  const tools = toolNames.map((name) => defineTool({ name, description: name, input: {}, handler: async () => ({ text: "" }) }));

  return { capabilities: {} as AgentRunInput["capabilities"], systemPrompt: "", firstMessage: "Do it.", tools, limits: {} as AgentRunInput["limits"], perRunBudgetUsd: 1, hasRequiredOutput: () => true };
}

const SPEC: AttachmentRow = { id: 7, fileName: "spec.pdf", sourceUrl: null, itemId: "T-12", textChars: 1200 };

describe("withTaskFiles", () => {
  it("leaves a PBI task as it was: the PBI's context lists its files", async () => {
    const original = input();

    assert.equal(await withTaskFiles(depsWith([SPEC]), info(5, "T-12"), original), original);
  });

  it("leaves a task without files as it was", async () => {
    const original = input();

    assert.equal(await withTaskFiles(depsWith([]), info(null, "T-12"), original), original);
  });

  it("lists a task's files and adds read_attachment when it has no PBI", async () => {
    const result = await withTaskFiles(depsWith([SPEC]), info(null, "T-12"), input(["read_file"]));

    assert.equal(result.firstMessage, "Do it.\n\n<attachments>\nUploaded by the user. Read them with read_attachment.\n- ATT-7 spec.pdf (for T-12; 1200 chars)\n</attachments>");
    assert.deepEqual(result.tools.map((tool) => tool.name), ["read_file", "read_attachment"]);
  });

  it("keeps a read_attachment the run already has", async () => {
    const result = await withTaskFiles(depsWith([SPEC]), info(null, "T-12"), input(["read_attachment"]));

    assert.deepEqual(result.tools.map((tool) => tool.name), ["read_attachment"]);
  });
});

describe("filesSinceBlock", () => {
  it("is empty for a run without a task or without new files", async () => {
    assert.equal(await filesSinceBlock(depsWith([SPEC]), undefined, new Date()), "");
    assert.equal(await filesSinceBlock(depsWith([]), "T-12", new Date()), "");
  });

  it("names the files attached since the earlier run", async () => {
    const block = await filesSinceBlock(depsWith([SPEC]), "T-12", new Date());

    assert.equal(block, "<new-attachments>\nThe user attached these files to the task after your previous run started. Read them with read_attachment.\n- ATT-7 spec.pdf\n</new-attachments>");
  });
});
