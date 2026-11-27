import assert from "node:assert/strict";
import { mkdir, mkdtemp, open, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { MAX_ATTACHMENT_BYTES } from "../attachablePath";
import type { AttachmentFile } from "../models/AttachmentFile";
import type { ActionContext } from "../models/ActionContext";
import type { ProblemReportContent } from "../models/ProblemReportContent";
import { reportProblemAction } from "./reportProblemAction";
import { runAction } from "./runAction";
import { sendProblemReportAction } from "./sendProblemReportAction";

const DRAFT_ID = "019a0000-0000-7000-8000-000000000001";
const draft = { id: DRAFT_ID, to: "reports@author.example", subject: "[PowerLoom report] Wrong total (PR-019a0000)", text: "Report: PR-019a0000\nTitle: Wrong total\n", files: [{ name: "report.json", size: 2300 }], expiresAt: "2026-11-27T11:00:00Z" };
const report = { vault: "work", title: "Wrong total", kind: "bug", component: "web", severity: "major", whatIDid: "Opened D:/Notes/work/a.md", expected: "A total", actual: "Password=abc123 shown", frequency: "once" };

// An empty log and no named runs: every query answers no rows, and its condition is kept for a test to read.
function emptyDb(conditions: SQL[]) {
  const answer = (resolve: (rows: unknown[]) => void) => resolve([]);
  const step = (name: string | symbol) => (condition: SQL) => (name === "where" && conditions.push(condition), query);
  const query: any = new Proxy({}, { get: (_target, name) => (name === "then" ? answer : step(name)) });

  return query;
}

function contextWith(mount: string, posted: { report: ProblemReportContent; files: AttachmentFile[] }[], conditions: SQL[] = []): ActionContext {
  const powerloom = {
    status: async () => ({ ok: false, error: "not answering" }),
    draftProblemReport: async (content: ProblemReportContent, files: AttachmentFile[]) => (posted.push({ report: content, files }), { ok: true, value: draft }),
  };

  return { db: emptyDb(conditions), actor: "chat:test", hostFolders: [{ hostRoot: "D:/Notes", mount }], powerloom } as unknown as ActionContext;
}

async function folderWith(files: Record<string, string>): Promise<string> {
  const mount = join(await mkdtemp(join(tmpdir(), "report-")), "vaults");

  await mkdir(mount);

  await Promise.all(Object.entries(files).map(([name, text]) => writeFile(join(mount, name), text)));

  return mount;
}

describe("problem.report", () => {
  it("posts the redacted report with its attachments and answers with the whole mail", async () => {
    const mount = await folderWith({ "run.log": "log line" });
    const posted: { report: ProblemReportContent; files: AttachmentFile[] }[] = [];

    const result = await runAction(reportProblemAction, contextWith(mount, posted), { ...report, attachments: ["D:/Notes/run.log"] });

    assert.ok(result.ok);
    assert.equal(posted[0].report.actor, "chat:test");
    assert.equal(posted[0].report.whatIDid, "Opened <vaults>/work/a.md");
    assert.equal(posted[0].report.actual, "Password=*** shown");
    assert.deepEqual(posted[0].files.map((file) => [file.fileName, file.contentType]), [["run.log", "text/plain"]]);
    assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(posted[0].report))).sort(), ["actor", "actual", "component", "diagnostics", "expected", "frequency", "kind", "severity", "steps", "title", "vault", "whatIDid"]);

    for (const part of ["To: reports@author.example", `Subject: ${draft.subject}`, "Attachments: report.json (3 KB)", "Title: Wrong total", `problem_send with draftId ${DRAFT_ID}`, "valid for 1 hour"]) {
      assert.ok(result.value.text.includes(part), part);
    }
  });

  it("shows the diagnostics it posted after the mail, with how to send it last", async () => {
    const posted: { report: ProblemReportContent; files: AttachmentFile[] }[] = [];

    const result = await runAction(reportProblemAction, contextWith(await folderWith({}), posted), report);

    assert.ok(result.ok);

    const shown = `Attached report.json also carries these diagnostics, exactly as sent:\n${JSON.stringify(posted[0].report.diagnostics, null, 2)}`;

    assert.ok(result.value.text.includes(`${draft.text.trimEnd()}\n\n${shown}\n\nTo send exactly this mail`));
    assert.match(result.value.text.split("\n").at(-1)!, /^To send exactly this mail, call problem_send /);
  });

  it("reads the error log of its own vault and of no vault only", async () => {
    const conditions: SQL[] = [];

    await runAction(reportProblemAction, contextWith(await folderWith({}), [], conditions), report);

    const errorLog = conditions.map((condition) => new PgDialect().sqlToQuery(condition)).find((query) => query.sql.includes('"log_entry"'))!;

    assert.match(errorLog.sql, /"log_entry"\."vault" = \$\d+ or "log_entry"\."vault" is null/);
    assert.ok(errorLog.params.includes("work"));
  });

  it("refuses an attachment PowerLoom wouldn't take, before posting anything", async () => {
    const mount = await folderWith({ ".env": "TOKEN=x", "notes.md": "# x", "Report.JSON": "{}", "a.log": "a" });
    const posted: { report: ProblemReportContent; files: AttachmentFile[] }[] = [];
    const context = contextWith(mount, posted);
    const refusal = async (name: string) => {
      const result = await runAction(reportProblemAction, context, { ...report, attachments: ["D:/Notes/a.log", name] });

      return result.ok ? "" : result.error;
    };

    assert.match(await refusal("D:/Notes/.env"), /secret/);
    assert.match(await refusal("D:/Notes/notes.md"), /png, jpg, txt, log or json/);
    assert.match(await refusal("D:/Notes/Report.JSON"), /report's own file/);
    assert.match(await refusal("C:/elsewhere/a.log"), /outside the folders/);
    assert.deepEqual(posted, []);
  });

  it("refuses attachments over 20 MB in all", async () => {
    const mount = await folderWith({});
    const half = await Promise.all(["a.log", "b.log"].map((name) => open(join(mount, name), "w")));

    await Promise.all(half.map((file) => file.truncate(MAX_ATTACHMENT_BYTES / 2 + 1)));
    await Promise.all(half.map((file) => file.close()));

    const result = await runAction(reportProblemAction, contextWith(mount, []), { ...report, attachments: ["D:/Notes/a.log", "D:/Notes/b.log"] });

    assert.match(result.ok ? "" : result.error, /larger than 20 MB in all/);
  });

  it("says which input is over PowerLoom's limits or not one of its choices", async () => {
    const wrong = { ...report, title: "two\nlines", kind: "agent_misbehaviour", component: "database", whatIDid: " ", steps: Array(21).fill("step"), attachments: Array(6).fill("a.log") };

    const result = await runAction(reportProblemAction, {} as ActionContext, wrong);

    for (const field of ["one line", "kind", "agent:<id>", "whatIDid", "steps", "attachments"]) {
      assert.ok(!result.ok && result.error.includes(field), field);
    }
  });

  it("takes an agent as the component", async () => {
    assert.equal(reportProblemAction.input.safeParse({ ...report, component: "agent:refinement" }).success, true);
  });
});

describe("problem.send", () => {
  const send = (answer: unknown) => sendProblemReportAction.run({ powerloom: { sendProblemReport: async () => answer } } as unknown as ActionContext, { draftId: DRAFT_ID });

  it("says the report was sent, why the mail failed, or PowerLoom's refusal", async () => {
    const sent = await send({ ok: true, value: { ok: true, detail: "Sent to reports@author.example." } });
    const failed = await send({ ok: true, value: { ok: false, detail: "SMTP refused." } });
    const refused = await send({ ok: false, error: "This report was already sent." });

    assert.deepEqual(sent, { ok: true, value: { text: "The report was sent. Sent to reports@author.example." } });
    assert.match(failed.ok ? "" : failed.error, /wasn't sent: SMTP refused\./);
    assert.deepEqual(refused, { ok: false, error: "This report was already sent." });
  });

  it("takes only a draft's id", () => {
    assert.equal(sendProblemReportAction.input.safeParse({ draftId: "PR-019a0000" }).success, false);
    assert.equal(sendProblemReportAction.input.safeParse({ draftId: DRAFT_ID }).success, true);
  });
});
