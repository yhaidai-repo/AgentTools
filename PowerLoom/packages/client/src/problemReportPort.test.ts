import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import { describe, it } from "node:test";
import type { ProblemReportContent } from "@powerloom/core";
import { createPowerLoomClient } from "./createPowerLoomClient";
import { problemReportPort } from "./problemReportPort";

// A PowerLoom that records what arrives and answers as told.
async function powerloomAnswering(status: number, body: unknown, run: (port: ReturnType<typeof problemReportPort>) => Promise<void>) {
  const received: { method: string; url: string; form: FormData | null }[] = [];
  const server = createServer(async (request, response) => {
    received.push(await callOf(request));
    response.writeHead(status, { "content-type": status < 400 ? "application/json" : "application/problem+json" }).end(JSON.stringify(body));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const { port } = server.address() as { port: number };

    await run(problemReportPort(createPowerLoomClient(`http://127.0.0.1:${port}`)));
  } finally {
    server.close();
  }

  return received;
}

async function callOf(request: IncomingMessage) {
  const bytes = Buffer.concat(await request.toArray());
  const type = request.headers["content-type"] ?? "";
  const form = type.startsWith("multipart/form-data") ? await new Response(bytes, { headers: { "content-type": type } }).formData() : null;

  return { method: request.method ?? "", url: request.url ?? "", form };
}

const report = { vault: "work", title: "Wrong total" } as ProblemReportContent;

describe("the problem-report port", () => {
  it("posts the report as JSON beside the files, each with its type", async () => {
    const draft = { id: "d1", to: "a@b.example", subject: "s", text: "t", files: [], expiresAt: "2026-11-27T11:00:00Z" };
    const received = await powerloomAnswering(200, draft, async (port) => {
      const answer = await port.draftProblemReport(report, [{ fileName: "run.log", contentType: "text/plain", bytes: new TextEncoder().encode("line") }]);

      assert.deepEqual(answer, { ok: true, value: draft });
    });
    const file = received[0].form!.get("files") as File;

    assert.deepEqual([received[0].method, received[0].url], ["POST", "/api/problem-reports/drafts"]);
    assert.deepEqual(JSON.parse(received[0].form!.get("report") as string), report);
    assert.deepEqual([file.name, file.type, await file.text()], ["run.log", "text/plain", "line"]);
  });

  it("sends a draft by its id", async () => {
    const received = await powerloomAnswering(200, { ok: true, detail: "Sent." }, async (port) => {
      assert.deepEqual(await port.sendProblemReport("d1"), { ok: true, value: { ok: true, detail: "Sent." } });
    });

    assert.deepEqual([received[0].method, received[0].url], ["POST", "/api/problem-reports/d1/send"]);
  });

  it("passes PowerLoom's refusal on", async () => {
    await powerloomAnswering(409, { detail: "This report was already sent." }, async (port) => {
      assert.deepEqual(await port.sendProblemReport("d1"), { ok: false, error: "This report was already sent." });
    });
  });
});
