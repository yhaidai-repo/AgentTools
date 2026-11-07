import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadNameLists, NAME_RUNS_SCRIPT, namesIn } from "./nameDetection";

const LISTS = { firstNames: new Set(["mary", "james", "john", "mark", "bill", "in"]), surnames: new Set(["smith", "kirk", "doe", "plan", "down", "save"]) };

function page(text: string) {
  const parent = { tagName: "P", closest: () => null, getClientRects: () => [{}] };
  const nodes = [{ textContent: text, parentElement: parent }];
  const document = {
    body: {},
    createTreeWalker: () => ({ nextNode: () => nodes.shift() ?? null }),
    querySelectorAll: () => [],
  };

  return { document, getComputedStyle: () => ({ visibility: "visible" }) };
}

describe("names that are places", () => {
  const lists = { firstNames: new Set(["morris", "crystal", "grant", "hope", "alice"]), surnames: new Set(["view", "lake", "park", "creek", "johnson"]) };

  it("leaves a place word in the surname slot alone", () => {
    assert.deepEqual(namesIn(["Morris View", "Crystal Lake"], lists), []);
  });

  it("leaves a pair alone when an organisation word follows it", () => {
    assert.deepEqual(namesIn(["Grant Park Nursing And Rehabilitation", "Grant Park Snf, LLC"], lists), []);
  });

  it("still finds a surname that can also be a place when nothing says it is one", () => {
    assert.deepEqual(namesIn(["Grant Park"], lists), ["Grant Park"]);
  });

  it("still finds a person next to other capitalised words", () => {
    assert.deepEqual(namesIn(["Alice Johnson Signed Today"], lists), ["Alice Johnson"]);
  });
});

describe("real names", () => {
  const found: [string, string][] = [
    ["Mary Smith", "Mary Smith"],
    ["Smith, Mary", "Smith, Mary"],
    ["JOHN DOE", "JOHN DOE"],
    ["James T. Kirk", "James T. Kirk"],
    ["Hello Mary Smith", "Mary Smith"],
  ];

  for (const [run, name] of found) {
    it(`finds ${name} in "${run}"`, () => {
      assert.deepEqual(namesIn([run], LISTS), [name]);
    });
  }

  for (const run of ["Save Plan", "Data Access", "Plan Mary", "In Plan"]) {
    it(`leaves "${run}" alone`, () => {
      assert.deepEqual(namesIn([run], LISTS), []);
    });
  }

  it("gives each name once", () => {
    assert.deepEqual(namesIn(["Mary Smith", "Mary Smith"], LISTS), ["Mary Smith"]);
  });

  it("carries the page script as code that collects runs and returns an error instead of throwing", () => {
    const { document, getComputedStyle } = page("Hello Mary Smith today");
    const run = new Function("document", "getComputedStyle", "NodeFilter", `return (${NAME_RUNS_SCRIPT})();`);

    assert.deepEqual(run(document, getComputedStyle, { SHOW_TEXT: 4 }).runs, ["Hello Mary Smith"]);
    assert.match(run({}, getComputedStyle, { SHOW_TEXT: 4 }).error, /Name detection failed/);
  });

  it("loads the shipped lists, in lower case", async () => {
    const lists = await loadNameLists();

    assert.ok(lists.firstNames.has("mary"));
    assert.ok(lists.surnames.has("smith"));
    assert.equal(lists.firstNames.has("save"), false);
  });
});
