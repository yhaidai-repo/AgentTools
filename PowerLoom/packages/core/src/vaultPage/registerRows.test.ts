import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WwwRecord } from "@powerloom/vault";
import type { ProjectRegisterRecord } from "../models/ProjectRegisterRecord";
import { registerRows, wwwRows } from "./registerRows";

const www = (id: string, title: string) => ({ id, title, project: "pvsi", kind: "complaint", fault: "Agent", status: "open", created: "2026-11-24", updated: "2026-11-24" }) as unknown as WwwRecord;
const issue = (id: string) => ({ id, title: `issue ${id}`, project: "pvs", path: "pvs/pvs-known-issues.md", status: "", resolved: false, updated: "2026-11-24" }) as unknown as ProjectRegisterRecord;

describe("register rows", () => {
  it("get unique keys when a log holds one id twice", () => {
    const keys = wwwRows([www("WWW-058", "first"), www("WWW-058", "second")]).map((row) => row.key);

    assert.equal(new Set(keys).size, 2);
  });

  it("get unique keys when a register holds one id twice", () => {
    const keys = registerRows([issue("KI-001"), issue("KI-001")]).map((row) => row.key);

    assert.equal(new Set(keys).size, 2);
  });
});
