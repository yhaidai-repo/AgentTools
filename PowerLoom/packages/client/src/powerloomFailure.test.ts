import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { powerloomFailure, problemDetail } from "./powerloomFailure";

const answered = (status: number) => ({ status }) as Response;

describe("problemDetail", () => {
  it("is the problem's detail, else its title", () => {
    assert.equal(problemDetail({ detail: "A review task needs a PBI.", title: "Bad Request" }, answered(400)), "A review task needs a PBI.");
    assert.equal(problemDetail({ title: "Bad Request" }, answered(400)), "Bad Request");
  });

  it("skips a blank detail and a blank title instead of answering them", () => {
    assert.equal(problemDetail({ detail: "", title: "  " }, answered(400)), "PowerLoom answered 400 without a message.");
    assert.equal(problemDetail({ detail: " ", title: "Bad Request" }, answered(400)), "Bad Request");
  });

  it("lists the validation errors when there is no detail and no title", () => {
    const errors = { Title: ["Title is required."], "Repos[0]": ["Unknown repo.", ""] };

    assert.equal(problemDetail({ detail: "", errors }, answered(400)), "Title: Title is required.; Repos[0]: Unknown repo.");
  });

  it("names the status when the answer has no problem at all", () => {
    assert.equal(problemDetail(undefined, answered(500)), "PowerLoom answered 500 without a message.");
    assert.equal(problemDetail("", answered(502)), "PowerLoom answered 502 without a message.");
  });

  it("is the error of a failed result", () => {
    assert.deepEqual(powerloomFailure({ detail: "" }, answered(400)), { ok: false, error: "PowerLoom answered 400 without a message." });
  });
});
