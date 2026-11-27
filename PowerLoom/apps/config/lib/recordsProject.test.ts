import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomClient } from "@powerloom/client";
import { loadRecordsProject, saveRecordsProject } from "./recordsProject";

function form(project: string): FormData {
  const data = new FormData();

  data.set("project", project);

  return data;
}

describe("the records project", () => {
  it("reads the saved project, an empty one as text, and null while PowerLoom can't answer", async () => {
    const answering = { GET: async () => ({ data: { project: "adoa" } }) } as unknown as PowerLoomClient;
    const unset = { GET: async () => ({ data: {} }) } as unknown as PowerLoomClient;
    const down = { GET: async () => { throw new TypeError("fetch failed"); } } as unknown as PowerLoomClient;

    assert.deepEqual([await loadRecordsProject(answering), await loadRecordsProject(unset), await loadRecordsProject(down)], ["adoa", "", null]);
  });

  it("saves the trimmed project and shows a refusal's message", async () => {
    const sent: unknown[] = [];
    const accepting = { PUT: async (url: string, options: unknown) => (sent.push([url, options]), { data: {}, response: new Response(null, { status: 200 }) }) } as unknown as PowerLoomClient;
    const refusing = { PUT: async () => ({ error: { detail: "No such project." }, response: new Response(null, { status: 400 }) }) } as unknown as PowerLoomClient;

    const saved = await saveRecordsProject(form(" adoa "), accepting);
    const refused = await saveRecordsProject(form("nope"), refusing);

    assert.deepEqual(sent, [["/api/problem-reports/record-settings", { body: { project: "adoa" } }]]);
    assert.deepEqual([saved.ok, refused], [true, { ok: false, message: "No such project." }]);
  });
});
