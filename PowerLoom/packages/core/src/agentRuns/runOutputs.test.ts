import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentRun, type PowerLoomDb } from "@powerloom/db";
import { loadRunOutputs } from "./runOutputs";

const NOTE = "pbi/PBI-1/notes.md";
const FIRST_VIDEO = "/recordings/powerloom-run-8238/login/video-1.webm";
const SECOND_SHOT = "/recordings/powerloom-run-8238/login/shots/after.png";

// The database holds no item: an output that is no recording stays in `notes`.
function emptyDb(): PowerLoomDb {
  const select = () => ({ from: () => ({ where: async () => [] }) });

  return { select } as unknown as PowerLoomDb;
}

function runWith(outputs: string[]): typeof agentRun.$inferSelect {
  return { id: 8238, pbiId: null, outputs } as unknown as typeof agentRun.$inferSelect;
}

describe("loadRunOutputs", () => {
  it("counts the recording files a browser case listed and leaves them out of the notes", async () => {
    const outputs = await loadRunOutputs(emptyDb(), runWith([FIRST_VIDEO, NOTE, SECOND_SHOT]));

    assert.equal(outputs.recordingFiles, 2);
    assert.deepEqual(outputs.notes, [NOTE]);
  });

  it("counts no recording for a run that listed none", async () => {
    const outputs = await loadRunOutputs(emptyDb(), runWith([NOTE]));

    assert.equal(outputs.recordingFiles, 0);
    assert.deepEqual(outputs.notes, [NOTE]);
  });
});
