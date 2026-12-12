import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, before, describe, it } from "node:test";
import { recordingRefOf } from "./recordingPaths";
import { findRunRecording, listRunRecordings } from "./runRecordings";

const root = mkdtempSync(join(tmpdir(), "recordings-"));
const outside = mkdtempSync(join(tmpdir(), "outside-"));
const run7 = join(root, "powerloom-run-7");
const originalPrefix = process.env.POWERLOOM_OWNER_PREFIX;

// Run 7's folder as the browser service leaves it, run 8's beside it, and a folder outside the volume.
before(async () => {
  await mkdir(join(run7, "login", "shots", ".hidden"), { recursive: true });
  await mkdir(join(run7, "AC2-form"), { recursive: true });
  await mkdir(join(root, "powerloom-run-8", "secret-case"), { recursive: true });
  await writeFile(join(run7, "login", "video-1.webm"), "0123456789");
  await writeFile(join(run7, "login", "form.png"), "png");
  await writeFile(join(run7, "login", "trace.zip"), "zip");
  await writeFile(join(run7, "login", "page-1.yml"), "snapshot");
  await writeFile(join(run7, "login", "console-1.log"), "log");
  await writeFile(join(run7, "login", "shots", "after.jpeg"), "jpeg");
  await writeFile(join(run7, "login", "shots", ".hidden", "secret.png"), "hidden");
  await writeFile(join(run7, "AC2-form", "after.jpeg"), "jpeg");
  await writeFile(join(root, "powerloom-run-8", "secret-case", "video.webm"), "other run");
  await writeFile(join(outside, "video.webm"), "outside");
  await symlink(outside, join(run7, "linked"), "junction");
  await symlink(outside, join(run7, "login", "linked-shots"), "junction");
});

afterEach(() => {
  if (originalPrefix === undefined) {
    delete process.env.POWERLOOM_OWNER_PREFIX;
  } else {
    process.env.POWERLOOM_OWNER_PREFIX = originalPrefix;
  }
});

describe("listRunRecordings", () => {
  it("lists the run's videos, screenshots and traces case by case, its folders' screenshots too, without snapshots, logs, dot names or links", async () => {
    const listed = await listRunRecordings(7, root);

    assert.deepEqual(listed, [
      { caseName: "AC2-form", file: "after.jpeg", kind: "image", bytes: 4 },
      { caseName: "login", file: "form.png", kind: "image", bytes: 3 },
      { caseName: "login", file: "shots/after.jpeg", kind: "image", bytes: 4 },
      { caseName: "login", file: "trace.zip", kind: "trace", bytes: 3 },
      { caseName: "login", file: "video-1.webm", kind: "video", bytes: 10 },
    ]);
  });

  it("is empty for a run that recorded nothing", async () => {
    assert.deepEqual(await listRunRecordings(9, root), []);
  });

  it("is empty, not an error, while POWERLOOM_OWNER_PREFIX is invalid", async () => {
    process.env.POWERLOOM_OWNER_PREFIX = "a/b";

    assert.deepEqual(await listRunRecordings(7, root), []);
    assert.equal(await findRunRecording(7, "login", ["form.png"], root), null);
  });
});

describe("findRunRecording", () => {
  it("opens a recording of the run's own folder, in a case's folder too, with its type and size", async () => {
    const video = await findRunRecording(7, "login", ["video-1.webm"], root);
    const shot = await findRunRecording(7, "login", ["shots", "after.jpeg"], root);

    assert.equal(video?.contentType, "video/webm");
    assert.equal(video?.bytes, 10);
    assert.equal((await video?.handle.readFile({ encoding: "utf8" })), "0123456789");
    assert.equal(shot?.file, "shots/after.jpeg");
    await video?.handle.close();
    await shot?.handle.close();
  });

  it("refuses anything outside the run's folder: paths, dot names, separators and another run's files", async () => {
    const refused: [string, string[]][] = [
      ["..", ["powerloom-run-8"]],
      ["..", ["powerloom-run-8", "secret-case", "video.webm"]],
      ["../powerloom-run-8/secret-case", ["video.webm"]],
      ["login", ["../../powerloom-run-8/secret-case/video.webm"]],
      ["login", ["..", "..", "powerloom-run-8", "secret-case", "video.webm"]],
      ["login/..", ["form.png"]],
      ["login\\..", ["form.png"]],
      [".", ["form.png"]],
      ["secret-case", ["video.webm"]],
      ["login", [".hidden.png"]],
      ["login", ["shots", ".hidden", "secret.png"]],
      ["login", ["shots\\after.jpeg"]],
    ];
    const found = await Promise.all(refused.map(([caseName, file]) => findRunRecording(7, caseName, file, root)));

    assert.deepEqual(found, refused.map(() => null));
  });

  it("refuses a file that isn't a recording, and a folder that links out of the volume", async () => {
    assert.equal(await findRunRecording(7, "login", ["page-1.yml"], root), null);
    assert.equal(await findRunRecording(7, "login", ["console-1.log"], root), null);
    assert.equal(await findRunRecording(7, "linked", ["video.webm"], root), null);
    assert.equal(await findRunRecording(7, "login", ["linked-shots", "video.webm"], root), null);
  });

  it("is not found, not an error, when the cleanup removed the run's folder", async () => {
    const gone = join(root, "powerloom-run-10", "case");

    await mkdir(gone, { recursive: true });
    await writeFile(join(gone, "video.webm"), "v");
    await rm(join(root, "powerloom-run-10"), { recursive: true });

    assert.equal(await findRunRecording(10, "case", ["video.webm"], root), null);
  });
});

describe("recordingRefOf", () => {
  it("names the run, case and file of a path the browser service listed, whatever prefix the stack gives its runs", () => {
    assert.deepEqual(recordingRefOf("/recordings/flowdev-powerloom-run-8238/login/shots/after.png"), { runId: 8238, caseName: "login", file: "shots/after.png", kind: "image" });
    assert.deepEqual(recordingRefOf("/recordings/powerloom-run-7/login/video-1.webm"), { runId: 7, caseName: "login", file: "video-1.webm", kind: "video" });
    assert.deepEqual(recordingRefOf("/recordings/powerloom-run-7/login/trace.zip"), { runId: 7, caseName: "login", file: "trace.zip", kind: "trace" });
  });

  it("is null for a path the file route would refuse", () => {
    const refused = [
      "/recordings/powerloom-run-7/login/../../powerloom-run-8/case/video.webm",
      "/recordings/../powerloom-run-7/login/video.webm",
      "/recordings/powerloom-run-7/login/.hidden.png",
      "/recordings/powerloom-run-7/login/shots/.hidden/secret.png",
      "/recordings/powerloom-run-7/login/page-1.yml",
      "/recordings/powerloom-run-7/login/console-1.log",
      "/recordings/powerloom-run-7/login/a/b/c/d/after.png",
      "/recordings/powerloom-run-7/login",
      "/recordings/powerloom-run-7/video.webm",
      "/recordings/login/video.webm",
      "C:\recordings\powerloom-run-7\login\video.webm",
      "notes/summary.md",
      "",
    ];

    assert.deepEqual(refused.map((path) => recordingRefOf(path)), refused.map(() => null));
  });
});
