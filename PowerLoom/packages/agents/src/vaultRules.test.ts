import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { readVaultRules } from "./vaultRules";

describe("readVaultRules", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "vault-rules-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("adds the notes section of POWERLOOM.md up to the next heading", async () => {
    await writeFile(join(root, "AGENTS.md"), "# Rules\nlayout");
    await writeFile(join(root, "POWERLOOM.md"), "## Facts\nf\n\n## Vault notes PowerLoom reads\ndrafts\nrecords\n\n## Code rules\nnot this");

    const rules = await readVaultRules(root);

    assert.equal(rules, "# Rules\nlayout\n\n## Vault notes PowerLoom reads\ndrafts\nrecords");
  });

  it("takes the section to the end of the file when it is the last one", async () => {
    await writeFile(join(root, "AGENTS.md"), "rules");
    await writeFile(join(root, "POWERLOOM.md"), "## Vault notes PowerLoom reads\nlast line\n");

    assert.equal(await readVaultRules(root), "rules\n\n## Vault notes PowerLoom reads\nlast line");
  });

  it("gives only AGENTS.md when POWERLOOM.md has no such section", async () => {
    await writeFile(join(root, "AGENTS.md"), "rules");
    await writeFile(join(root, "POWERLOOM.md"), "## Facts\nf");

    assert.equal(await readVaultRules(root), "rules");
  });

  it("gives only AGENTS.md when POWERLOOM.md is missing", async () => {
    await writeFile(join(root, "AGENTS.md"), "rules");

    assert.equal(await readVaultRules(root), "rules");
  });

  it("says AGENTS.md is missing when it is", async () => {
    assert.equal(await readVaultRules(root), "(no AGENTS.md)");
  });
});
