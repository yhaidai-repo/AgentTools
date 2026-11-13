import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { localItem } from "@powerloom/db";
import { noRepos } from "../repos/openRepos";
import { buildTaskResearchMessage } from "./researchMessage";

type ItemRow = typeof localItem.$inferSelect;

const taskWith = (body: string | null, data: Record<string, unknown> = {}, pbiId: number | null = null) => ({ id: "GT-001", title: "Tools test", body, pbiId, data: { createdBy: "user", repos: [], ...data } }) as unknown as ItemRow;

describe("buildTaskResearchMessage", () => {
  it("gives a task without a PBI its question, its goal and the repos block, and names no criteria", () => {
    const task = taskWith("Does every read tool available to this agent work?", { doneWhen: "Each tool tested and the result logged", goal: "Each tool tested and the result logged" });

    const message = buildTaskResearchMessage(task, noRepos());

    assert.match(message, /^Answer this research task\. It belongs to no PBI\./);
    assert.match(message, /Question: Does every read tool available to this agent work\?/);
    assert.match(message, /Goal: Each tool tested and the result logged/);
    assert.doesNotMatch(message, /criteria/);
    assert.match(message, /<repos>\nnone: Read repositories is off/);
  });

  it("names the PBI's acceptance criteria for a user's task of a PBI", () => {
    const message = buildTaskResearchMessage(taskWith("Which export formats exist?", {}, 7), noRepos());

    assert.match(message, /Created by the user: the criteria are the PBI's acceptance criteria/);
  });

  it("asks no question of a body that is only the folded Done-when line, and shows that line on its own", () => {
    const message = buildTaskResearchMessage(taskWith("Done when: each tool is tested"), noRepos());

    assert.doesNotMatch(message, /Question:/);
    assert.match(message, /\nGoal: -\nDone when: each tool is tested\n/);
  });

  it("shows a folded Goal line instead of an empty goal", () => {
    const message = buildTaskResearchMessage(taskWith("Goal: know the tools\nDone when: each tool is tested"), noRepos());

    assert.doesNotMatch(message, /Question:|Goal: -/);
    assert.match(message, /\nGoal: know the tools\nDone when: each tool is tested\n/);
  });

  it("keeps the folded lines out of the question of a body with text", () => {
    const message = buildTaskResearchMessage(taskWith("Does every tool work?\n\nDone when: each tool is tested"), noRepos());

    assert.match(message, /\nQuestion: Does every tool work\?\nGoal: -\nDone when: each tool is tested\n/);
  });

  it("asks the title of a task without a body", () => {
    const message = buildTaskResearchMessage(taskWith(null), noRepos());

    assert.match(message, /\nQuestion: Tools test\nGoal: -\n/);
  });
});
