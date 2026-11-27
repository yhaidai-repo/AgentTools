import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { MAX_ACTION_BYTES, MAX_ACTION_FILES, MAX_ACTION_FOLDERS } from "./constants";
import { listedContent } from "./listedContent";
import { readFolderFiles } from "./readFolderFiles";
import { writeText } from "./testing/vaultFixture";

describe("reading an action's folder", () => {
  let root: string;
  let folder: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "actions-folder-test-"));
    folder = join(root, "action");

    await mkdir(folder);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  const write = (path: string, content = "") => writeText(join(folder, path), content);

  async function errorOf(path = folder): Promise<string> {
    const read = await readFolderFiles(path);

    assert.ok(!read.ok);

    return read.error;
  }

  it("gives every file in path order", async () => {
    await Promise.all([write("main.ts", "main"), write("lib/b.ts", "b"), write("lib/deeper/a.ts", "a"), write("empty.json")]);

    const read = await readFolderFiles(folder);

    assert.ok(read.ok);
    assert.deepEqual(
      read.value.map((file) => [file.path, file.content.toString()]),
      [["empty.json", ""], ["lib/b.ts", "b"], ["lib/deeper/a.ts", "a"], ["main.ts", "main"]],
    );
  });

  it("doesn't follow a link inside the folder", async () => {
    const outside = join(root, "outside");

    await writeText(join(outside, "secret.ts"), "secret");
    await write("lib/main.ts");
    await symlink(outside, join(folder, "lib", "shared"), "junction");

    assert.equal(await errorOf(), `"lib/shared" is a link or a special file: an action's folder holds plain files only.`);
  });

  it("doesn't follow a folder that is itself a link", async () => {
    await write("main.ts");
    await symlink(folder, join(root, "linked"), "junction");

    assert.match(await errorOf(join(root, "linked")), /folder is a link/);
  });

  it("takes as many files as the limit, and no more", async () => {
    await Promise.all(Array.from({ length: MAX_ACTION_FILES }, (_, index) => write(`data/${index}.json`)));

    assert.ok((await readFolderFiles(folder)).ok);

    await write("one-more.json");

    assert.match(await errorOf(), /holds at most 200 files/);
  });

  it("takes as many folders as the limit, and no more", async () => {
    await Promise.all(Array.from({ length: MAX_ACTION_FOLDERS }, (_, index) => mkdir(join(folder, `${index}`))));

    assert.ok((await readFolderFiles(folder)).ok);

    await mkdir(join(folder, "one-more"));

    assert.match(await errorOf(), /in at most 200 folders/);
  });

  it("takes as many bytes as the limit, and no more", async () => {
    await write("data.json", "x".repeat(MAX_ACTION_BYTES));

    assert.ok((await readFolderFiles(folder)).ok);

    await write("one-more.json", "x");

    assert.match(await errorOf(), /5242880 bytes/);
  });

  for (const size of [3, 5]) {
    it(`refuses a file of 4 bytes that was listed with ${size}`, async () => {
      await write("main.ts", "four");

      await assert.rejects(listedContent(folder, { path: "main.ts", size }), /"main\.ts" changed while it was read/);
    });
  }

  it("refuses a file that a folder has replaced", async () => {
    await mkdir(join(folder, "main.ts"));

    await assert.rejects(listedContent(folder, { path: "main.ts", size: 0 }));
  });
});
