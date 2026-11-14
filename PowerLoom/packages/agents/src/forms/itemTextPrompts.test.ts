import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { ITEM_TEXT_LIMITS } from "@powerloom/core";
import { shippedPromptText } from "../prompts";

const POWERLOOM_MD = new URL("../../../../templates/vault/POWERLOOM.md", import.meta.url);

describe("the text that teaches the question and finding limits", () => {
  it("names the numbers the create tools enforce, in the agent framework", async () => {
    const framework = (await shippedPromptText("_framework")) ?? "";

    assert.match(framework, new RegExp(`at most ${ITEM_TEXT_LIMITS.question}\\s+characters\\)`));
    assert.match(framework, new RegExp(`why it matters in 1-2 sentences \\(at most ${ITEM_TEXT_LIMITS.why}\\)`));
    assert.match(framework, new RegExp(`options \\(at most ${ITEM_TEXT_LIMITS.option}\\s+characters each\\)`));
    assert.match(framework, new RegExp(`1-2\\s+sentences \\(at most ${ITEM_TEXT_LIMITS.finding} characters\\)`));
    assert.match(framework, new RegExp(`at most ${ITEM_TEXT_LIMITS.evidenceEntries}, ${ITEM_TEXT_LIMITS.evidenceEntry} characters each`));
  });

  it("names the same numbers in the vault's POWERLOOM.md", async () => {
    const text = await readFile(POWERLOOM_MD, "utf8");

    assert.match(text, new RegExp(`at most ${ITEM_TEXT_LIMITS.question} characters`));
    assert.match(text, new RegExp(`\\(at most ${ITEM_TEXT_LIMITS.why}\\)`));
    assert.match(text, new RegExp(`at most ${ITEM_TEXT_LIMITS.option} characters each`));
    assert.match(text, new RegExp(`\\(each at most ${ITEM_TEXT_LIMITS.finding} characters\\)`));
    assert.match(text, new RegExp(`at most ${ITEM_TEXT_LIMITS.evidenceEntries} entries of ${ITEM_TEXT_LIMITS.evidenceEntry} characters each`));
  });
});
