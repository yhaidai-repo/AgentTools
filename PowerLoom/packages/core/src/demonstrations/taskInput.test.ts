import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { guideRequestBlock, guideRequestSchema, readGuideRequest } from "./request";
import { demonstrationInput, demonstrationTaskDescription } from "./taskInput";

const input = demonstrationInput.parse({ mode: "remote-url", url: "https://app.example.test/admin", audience: "Support", environment: "test", permittedActions: "view only", data: "synthetic tenant", owner: "Support" });

describe("demonstrationTaskDescription", () => {
  it("keeps another type's description as it is", () => {
    assert.deepEqual(demonstrationTaskDescription("research", "Find the cause.", null), { ok: true, value: "Find the cause." });
  });

  it("refuses a demonstration without inputs or an input block", () => {
    const described = demonstrationTaskDescription("demonstration", "Show the admin flow.", null);

    assert.equal(described.ok, false);
    assert.match(described.ok ? "" : described.error, /pass demonstration/);
  });

  it("writes the inputs as the task's input block, with the entry URL's origin by default", () => {
    const described = demonstrationTaskDescription("demonstration", "Show the admin flow.", input);

    assert.equal(described.ok, true);
    const request = readGuideRequest(described.ok ? described.value : "");

    assert.deepEqual(request.allowedOrigins, ["https://app.example.test"]);
    assert.equal(request.audience, "Support");
    assert.match(described.ok ? described.value : "", /^Show the admin flow\./);
  });

  it("replaces an input block the description already has", () => {
    const old = guideRequestSchema.parse({ ...input, url: "https://old.example.test", allowedOrigins: ["https://old.example.test"] });
    const described = demonstrationTaskDescription("demonstration", "Show the admin flow." + guideRequestBlock(old), input);
    const value = described.ok ? described.value : "";

    assert.equal(value.match(/\x60{3}demonstration/g)?.length, 1);
    assert.equal(readGuideRequest(value).url, "https://app.example.test/admin");
  });

  it("accepts a description that already carries a valid input block", () => {
    const body = "Show the admin flow." + guideRequestBlock(guideRequestSchema.parse({ ...input, allowedOrigins: ["https://app.example.test"] }));

    assert.deepEqual(demonstrationTaskDescription("demonstration", body, null), { ok: true, value: body });
  });

  it("names what is wrong with inputs the guide can't use", () => {
    const described = demonstrationTaskDescription("demonstration", "Show it.", { ...input, mode: "local-stack" });

    assert.equal(described.ok, false);
    assert.match(described.ok ? "" : described.error, /Local mode needs the branch and service names/);
  });
});

describe("demonstration sensitive types", () => {
  it("keeps sensitiveTypes in the task's input block, none by default", () => {
    const described = demonstrationTaskDescription("demonstration", "Show it.", { ...input, sensitiveTypes: ["phi"] });
    const plain = demonstrationTaskDescription("demonstration", "Show it.", input);

    assert.deepEqual(readGuideRequest(described.ok ? described.value : "").sensitiveTypes, ["phi"]);
    assert.deepEqual(readGuideRequest(plain.ok ? plain.value : "").sensitiveTypes, []);
  });

  it("refuses an unknown type", () => {
    assert.equal(demonstrationInput.safeParse({ ...input, sensitiveTypes: ["passwords"] }).success, false);
  });
});
