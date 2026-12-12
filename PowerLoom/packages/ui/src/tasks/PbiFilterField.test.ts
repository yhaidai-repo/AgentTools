import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TaskFilter } from "@powerloom/core/src/models/TaskFilter";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PbiFilterField } from "./PbiFilterField";

const NOT_A_PBI = "Not a PBI id: use Search for task ids and titles";

const filterWith = (overrides: Partial<TaskFilter>) => ({ kind: "", status: "all", pbi: "", q: "", range: "all", page: 1, size: 50, ...overrides }) as TaskFilter;
const html = (filter: TaskFilter) => renderToStaticMarkup(createElement(PbiFilterField, { filter, scope: {} }));

describe("PbiFilterField", () => {
  it("says a value that is neither none nor a PBI id, instead of ignoring it", () => {
    assert.match(html(filterWith({ pbi: "Q-39657-018" })), new RegExp(NOT_A_PBI));
  });

  it("says nothing for any, none or a PBI id", () => {
    for (const pbi of ["", "none", "39657"]) {
      assert.doesNotMatch(html(filterWith({ pbi })), new RegExp(NOT_A_PBI));
    }
  });

  it("keeps the search text when the PBI changes", () => {
    assert.match(html(filterWith({ q: "Q-18" })), /<input type="hidden" name="q" value="Q-18"\/>/);
  });
});
