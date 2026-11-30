import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { powerloomResult, problemLink } from "./powerloom";

const refused = new Response(null, { status: 400 });
const LINK = { url: "https://console.developers.google.com/apis/x", label: "Enable it" };

describe("powerloomResult", () => {
  it("carries the problem's link next to its message", () => {
    const result = powerloomResult({ error: { detail: "API is off.", link: LINK }, response: refused }, "Done.");

    assert.deepEqual(result, { ok: false, message: "API is off.", pageLink: { href: LINK.url, label: "Enable it" } });
  });

  it("has no link key when the problem has none", () => {
    assert.deepEqual(powerloomResult({ error: { detail: "No." }, response: refused }, "Done."), { ok: false, message: "No." });
  });

  it("drops a link that isn't https", () => {
    assert.equal(problemLink({ link: { url: "javascript:alert(1)", label: "x" } }), undefined);
    assert.equal(problemLink({ link: { url: "http://example.com", label: "x" } }), undefined);
    assert.equal(problemLink({ link: { url: 5, label: "x" } }), undefined);
    assert.equal(problemLink(undefined), undefined);
  });
});
