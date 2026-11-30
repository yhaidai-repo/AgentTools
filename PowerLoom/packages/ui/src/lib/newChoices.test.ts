import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { InstallChoice } from "@powerloom/core";
import type { UpdateNotice } from "../models/UpdateNotice";
import { chosenNames, installFor, toggleChoice } from "./newChoices";

const DEVHUB: InstallChoice = { name: "devhub", title: "DevHub: agents run local app stacks, on this PC", kind: "host" };
const SEARXNG: InstallChoice = { name: "searxng", title: "SearXNG: web search for agents", kind: "option" };

describe("toggleChoice", () => {
  it("ticks a name that is not ticked and unticks one that is", () => {
    assert.deepEqual(toggleChoice([], "devhub"), ["devhub"]);
    assert.deepEqual(toggleChoice(["devhub", "searxng"], "devhub"), ["searxng"]);
  });

  it("leaves the list it was given as it was", () => {
    const selected = ["devhub"];

    toggleChoice(selected, "searxng");

    assert.deepEqual(selected, ["devhub"]);
  });
});

describe("chosenNames", () => {
  it("sends nothing while nothing is ticked", () => {
    assert.deepEqual(chosenNames([DEVHUB, SEARXNG], []), []);
  });

  it("sends the ticked names in the release's order", () => {
    assert.deepEqual(chosenNames([DEVHUB, SEARXNG], ["searxng", "devhub"]), ["devhub", "searxng"]);
  });

  it("drops a name the release no longer offers", () => {
    assert.deepEqual(chosenNames([SEARXNG], ["devhub", "searxng"]), ["searxng"]);
  });

  it("sends nothing when the release offers nothing", () => {
    assert.deepEqual(chosenNames([], ["devhub"]), []);
  });
});

describe("installFor", () => {
  const available = (newChoices: InstallChoice[]): UpdateNotice => ({ kind: "available", latestCommit: "2222222", releaseNotes: [], newChoices });

  it("sends the ticked names with Update", () => {
    assert.deepEqual(installFor(available([DEVHUB, SEARXNG]), ["searxng"]), ["searxng"]);
  });

  it("sends nothing with Update when the release offers nothing, as the popup always did", () => {
    assert.deepEqual(installFor(available([]), ["devhub"]), []);
  });

  it("sends the ticked names with Try again, which lists the choices again", () => {
    assert.deepEqual(installFor({ kind: "failed", message: "build failed", newChoices: [DEVHUB] }, ["devhub"]), ["devhub"]);
  });

  it("sends nothing from a notice that has no list", () => {
    assert.deepEqual(installFor({ kind: "updating", runsInProgress: 0 }, ["devhub"]), []);
  });
});
