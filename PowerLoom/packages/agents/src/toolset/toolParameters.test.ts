import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import { parametersOf } from "./toolParameters";

describe("parametersOf", () => {
  it("lists each input with its JSON type, whether it is required and its description", () => {
    const input = {
      query: z.string().describe("The query to run"),
      limit: z.number().int().optional().describe("Rows at most"),
      kinds: z.array(z.enum(["sql", "azure"])).default([]),
      note: z.string().nullable().optional(),
    };

    assert.deepEqual(parametersOf(input), [
      { name: "query", type: "string", required: true, description: "The query to run" },
      { name: "limit", type: "integer", required: false, description: "Rows at most" },
      { name: "kinds", type: "(\"sql\" | \"azure\")[]", required: false, description: "" },
      { name: "note", type: "string", required: false, description: "" },
    ]);
  });

  it("gives no parameters for a tool without inputs", () => {
    assert.deepEqual(parametersOf({}), []);
  });
});
