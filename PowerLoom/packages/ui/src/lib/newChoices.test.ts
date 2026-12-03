import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { InstallChoice } from "@powerloom/core";
import type { UpdateNotice } from "../models/UpdateNotice";
import { choicesOf, chosenNames, installFor, toggleChoice } from "./newChoices";

const DEVHUB: InstallChoice = { name: "devhub", title: "DevHub: agents run local app stacks, on this PC", kind: "host" };
const SEARXNG: InstallChoice = { name: "searxng", title: "SearXNG: web search for agents", kind: "option", installed: true };

describe("toggleChoice", () => {
  it("flips a name that is not flipped and flips back one that is", () => {
    assert.deepEqual(toggleChoice([], "devhub"), ["devhub"]);
    assert.deepEqual(toggleChoice(["devhub", "searxng"], "devhub"), ["searxng"]);
  });

  it("leaves the list it was given as it was", () => {
    const toggled = ["devhub"];

    toggleChoice(toggled, "searxng");

    assert.deepEqual(toggled, ["devhub"]);
  });
});

describe("chosenNames", () => {
  it("ticks an installed app and not a new one before the user touches anything", () => {
    assert.deepEqual(chosenNames([DEVHUB, SEARXNG], []), ["searxng"]);
  });

  it("ticks a new app the user flipped and unticks an installed one the user flipped", () => {
    assert.deepEqual(chosenNames([DEVHUB, SEARXNG], ["devhub"]), ["devhub", "searxng"]);
    assert.deepEqual(chosenNames([DEVHUB, SEARXNG], ["searxng"]), []);
  });

  it("sends the ticked names in the release's order", () => {
    assert.deepEqual(chosenNames([SEARXNG, DEVHUB], ["devhub"]), ["searxng", "devhub"]);
  });

  it("drops a name the release no longer offers", () => {
    assert.deepEqual(chosenNames([SEARXNG], ["devhub"]), ["searxng"]);
  });

  it("sends nothing when the release offers nothing", () => {
    assert.deepEqual(chosenNames([], ["devhub"]), []);
  });
});

describe("installFor", () => {
  const available = (newChoices: InstallChoice[]): UpdateNotice => ({ kind: "available", latestCommit: "2222222", latestVersion: null, releaseNotes: [], newChoices });

  it("sends the installed apps left ticked and the new ones the user ticked with Update", () => {
    assert.deepEqual(installFor(available([DEVHUB, SEARXNG]), []), ["searxng"]);
    assert.deepEqual(installFor(available([DEVHUB, SEARXNG]), ["devhub"]), ["devhub", "searxng"]);
  });

  it("leaves out an installed app the user unticked, which the updater removes", () => {
    assert.deepEqual(installFor(available([DEVHUB, SEARXNG]), ["searxng"]), []);
  });

  it("sends nothing with Update when the release offers nothing, as the popup always did", () => {
    assert.deepEqual(installFor(available([]), ["devhub"]), []);
  });

  it("sends the ticked names with Try again, which lists the choices again", () => {
    assert.deepEqual(installFor({ kind: "failed", message: "build failed", newChoices: [DEVHUB] }, ["devhub"]), ["devhub"]);
  });

  it("sends nothing from a notice that has no list", () => {
    assert.deepEqual(installFor({ kind: "updating", runsInProgress: 0 }, ["devhub"]), []);
    assert.deepEqual(choicesOf({ kind: "hidden" }), []);
  });
});
