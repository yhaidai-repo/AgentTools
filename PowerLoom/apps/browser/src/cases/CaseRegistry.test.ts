import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "node:test";
import { readProxyToken } from "@powerloom/sandbox";
import { fakeMcps, SECRET, testConfig } from "../testing/fakeMcp";
import { CaseRegistry } from "./CaseRegistry";

const REQUEST = { owner: "powerloom-run-7", case: "login", runId: 7, allowedOrigins: ["http://localhost:5000"], redact: ["pa55word"] };

describe("CaseRegistry", () => {
  test("opens one case per owner with a pass for its origins and its secrets file", async () => {
    const mcps = fakeMcps();
    const registry = new CaseRegistry(testConfig(47_901), mcps.start);
    const opened = await registry.open(REQUEST);
    const again = await registry.open(REQUEST);
    const proxy = (mcps.configs[0] as { browser: { launchOptions: { proxy: { server: string; password: string } } } }).browser.launchOptions.proxy;

    assert.equal(opened.ok, true);
    assert.equal(again.ok ? 0 : again.status, 409);
    assert.equal(proxy.server, "http://browser-egress:3129");
    assert.deepEqual(readProxyToken(SECRET, proxy.password), ["http://localhost:5000"]);
    assert.ok(mcps.launches[0].secretsFile && existsSync(mcps.launches[0].secretsFile));
    await registry.closeAll();
  });

  test("refuses a case past the most the service runs at once", async () => {
    const registry = new CaseRegistry(testConfig(47_911, 1), fakeMcps().start);

    await registry.open(REQUEST);

    const refused = await registry.open({ ...REQUEST, owner: "powerloom-run-8" });

    assert.equal(refused.ok ? 0 : refused.status, 503);
    await registry.closeAll();
  });

  test("a close stops the recordings in the agent's session and lists the case's files", async () => {
    const mcps = fakeMcps();
    const config = testConfig(47_921);
    const registry = new CaseRegistry(config, mcps.start);

    await registry.open(REQUEST);
    registry.caseFor(REQUEST.owner)!.session.sessionId = "session-1";
    await mkdir(join(config.recordingsRoot, "powerloom-run-7", "login"), { recursive: true });
    await writeFile(join(config.recordingsRoot, "powerloom-run-7", "login", "video.webm"), "v");

    const closed = await registry.close(REQUEST.owner);

    assert.deepEqual(mcps.calls.map((call) => call.tool), ["browser_stop_video", "browser_stop_tracing", "browser_close"]);
    assert.equal(closed.ok && closed.value.artifacts.length === 1 && closed.value.artifacts[0].endsWith("powerloom-run-7/login/video.webm"), true);
    assert.equal(existsSync(mcps.launches[0].configFile), false);
    assert.equal(registry.list().length, 0);
  });

  test("an open case reports the one viewport every case has, for the video's size", async () => {
    const registry = new CaseRegistry(testConfig(47_961), fakeMcps().start);
    const opened = await registry.open(REQUEST);

    assert.deepEqual(opened.ok && opened.value.viewport, { width: 1440, height: 900 });
    await registry.closeAll();
  });

  test("a close that drops screenshots removes the images and keeps the video and the trace", async () => {
    const config = testConfig(47_971);
    const registry = new CaseRegistry(config, fakeMcps().start);
    const folder = join(config.recordingsRoot, "powerloom-run-7", "login");

    await registry.open(REQUEST);
    await mkdir(join(folder, "shots"), { recursive: true });
    await Promise.all(["video.webm", "trace.zip", "form.png", "shots/after.jpeg"].map((file) => writeFile(join(folder, file), "x")));

    const closed = await registry.close(REQUEST.owner, false);
    const kept = closed.ok ? closed.value.artifacts.map((file) => file.slice(file.lastIndexOf("/") + 1)) : [];

    assert.deepEqual(kept, ["trace.zip", "video.webm"]);
  });

  test("typing answers with the typed value replaced", async () => {
    const registry = new CaseRegistry(testConfig(47_931), fakeMcps().start);

    await registry.open(REQUEST);
    registry.caseFor(REQUEST.owner)!.session.sessionId = "session-1";

    const typed = await registry.type(REQUEST.owner, { element: "Password", target: "e12", text: "pa55word", submit: true });

    assert.equal(typed.ok && typed.value.text, 'did browser_type {"element":"Password","target":"e12","text":"<secret>","submit":true}');
    await registry.closeAll();
  });

  test("a case nobody touched for the idle time closes", async () => {
    let now = new Date("2026-10-30T10:00:00Z");
    const registry = new CaseRegistry(testConfig(47_941), fakeMcps().start, () => now);

    await registry.open(REQUEST);
    now = new Date("2026-10-30T10:29:00Z");
    assert.deepEqual(await registry.closeIdle(), []);
    now = new Date("2026-10-30T10:31:00Z");
    assert.deepEqual(await registry.closeIdle(), ["powerloom-run-7"]);
  });
});
