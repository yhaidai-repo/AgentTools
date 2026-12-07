import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { ReadLog } from "../evidence/ReadLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { TechWriterDraft } from "./models/TechWriterDraft";
import { createTechWriterTools } from "./techWriterTools";
import { TechWriterWriter } from "./TechWriterWriter";

const RULES = "## Frontmatter\n```yaml\ntitle: string # required\n```\n";
const TEMPLATE = "## Vault notes PowerLoom reads\n**Drafts**:\n```yaml\ntitle: string\n```\n";

function note(body: string): string {
  return `---\ntitle: A note\n---\n${body}\n`;
}

async function makeVault(files: Record<string, string> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "write-note-"));

  for (const [path, content] of Object.entries({ "AGENTS.md": RULES, "POWERLOOM.md": TEMPLATE, ...files })) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }

  return root;
}

function writeNoteIn(root: string, mergedDraft: string | null = null) {
  const draft: TechWriterDraft = { edits: [], findings: [], home: null, summary: null, closure: null };
  const tool = createTechWriterTools(draft, root, mergedDraft).find((candidate) => candidate.name === "write_note")!;
  const write = (path: string, body: string) => tool.handler({ path, content: note(body), takesDraftPlace: false });

  return { draft, write };
}

describe("write_note and the vault linter", () => {
  it("refuses a note with a broken link and keeps nothing of it", async () => {
    const { draft, write } = writeNoteIn(await makeVault());

    const answer = await write("shop/returns.md", "See [[nowhere]].");

    assert.equal(answer.isError, true);
    assert.match(answer.text, /^Not saved: [\s\S]*link-broken.*\[\[nowhere\]\]/);
    assert.deepEqual(draft.edits, []);
  });

  it("saves a note with warnings only and lists them", async () => {
    const { draft, write } = writeNoteIn(await makeVault());

    const answer = await write("shop/returns.md", "The host is 10.1.2.3.");

    assert.equal(answer.isError, undefined);
    assert.match(answer.text, /noted[\s\S]*Warnings:\n- warning \[sensitive\]/);
    assert.equal(draft.edits.length, 1);
  });

  it("does not refuse for a violation the note already has on disk", async () => {
    const { draft, write } = writeNoteIn(await makeVault({ "shop/returns.md": note("See [[nowhere]].") }));

    const answer = await write("shop/returns.md", "See [[nowhere]]. One more fact.");

    assert.equal(answer.isError, undefined);
    assert.equal(draft.edits.length, 1);
  });

  it("resolves a link to a note this run wrote before", async () => {
    const { write } = writeNoteIn(await makeVault());

    await write("shop/orders.md", "Orders.");
    const answer = await write("shop/returns.md", "See [[orders]].");

    assert.equal(answer.isError, undefined);
  });

  it("lets a note take the name of the draft the run merges, but not of another note", async () => {
    const root = await makeVault({ "draft/returns.md": note("Draft."), "shop/orders.md": note("Orders.") });
    const { write } = writeNoteIn(root, "draft/returns.md");

    assert.equal((await write("shop/returns.md", "Facts.")).isError, undefined);
    assert.match((await write("shop/billing/orders.md", "Facts.")).text, /name-duplicate/);
  });

  it("lints in the task's vault once the writer has its context", async () => {
    const root = await makeVault({ "draft/returns.md": note("Draft.") });
    const writer = new TechWriterWriter({ db: {}, docsVault: {}, docsRoot: root, docsVaultName: "docs", vaults: null } as unknown as AgentDeps);
    const task = { id: "DT-001", kind: "draft-merge", pbiId: null, vault: "docs", data: { draft: "returns", path: "draft/returns.md", project: "shop" } };

    await writer.contextBlocks(task as never);
    const writeNote = writer.tools(new ReadLog("DT-001")).find((tool) => tool.name === "write_note")!;
    const refused = await writeNote.handler({ path: "shop/returns.md", content: note("[[nowhere]]"), takesDraftPlace: true });
    const saved = await writeNote.handler({ path: "shop/returns.md", content: note("Facts."), takesDraftPlace: true });

    assert.equal(refused.isError, true);
    assert.equal(saved.isError, undefined);
  });
});
