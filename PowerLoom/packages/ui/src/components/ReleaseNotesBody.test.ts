import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReleaseNotesBody } from "./ReleaseNotesBody";

const NEWEST = { heading: "2026-12-01", items: ["The backlog opens faster.", "Vault reviews keep their place."] };
const OLDER = { heading: "2026-11-20 - Notes", items: ["Update notes show what is new."] };

function render(sections: Parameters<typeof ReleaseNotesBody>[0]["sections"]): string {
  return renderToStaticMarkup(createElement(ReleaseNotesBody, { sections }));
}

describe("the release notes of an offered update", () => {
  it("lists the newest section's points", () => {
    const html = render([NEWEST]);

    assert.match(html, /<li>The backlog opens faster\.<\/li><li>Vault reviews keep their place\.<\/li>/);
    assert.doesNotMatch(html, /<details/);
  });

  it("folds the older sections under Earlier, closed", () => {
    const html = render([NEWEST, OLDER]);
    const [shown, folded] = html.split("<details");

    assert.match(shown, /The backlog opens faster\./);
    assert.doesNotMatch(shown, /Update notes show/);
    assert.match(folded, /^ class="update-earlier"><summary>Earlier<\/summary>/);
    assert.match(folded, /<h3>2026-11-20 - Notes<\/h3>/);
    assert.match(folded, /Update notes show what is new\./);
  });

  it("only says a new version is available without notes", () => {
    const html = render([]);

    assert.equal(html, "<p>A new version of PowerLoom is available.</p>");
  });

  it("shows points that repeat", () => {
    const html = render([{ heading: "2026-12-01", items: ["Faster.", "Faster."] }]);

    assert.equal(html.match(/<li>Faster\.<\/li>/g)?.length, 2);
  });

  it("shows no count of changes or commits", () => {
    const html = render([NEWEST, OLDER]);

    assert.doesNotMatch(html, /new change|commit|release branch/i);
  });
});
