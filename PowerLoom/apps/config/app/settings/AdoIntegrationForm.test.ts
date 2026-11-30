import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { adoStatusLine } from "@/lib/adoStatusLine";
import { missingAdoFields } from "@/lib/adoConnectionFields";
import type { AdoIntegrationValues } from "@/models/AdoIntegrationValues";
import { AdoIntegrationForm } from "./AdoIntegrationForm";

const EMPTY: AdoIntegrationValues = { enabled: false, orgUrl: "", project: "", team: "", user: "", hasPat: false };
const FILLED: AdoIntegrationValues = { enabled: true, orgUrl: "https://dev.azure.com/org", project: "Proj", team: "Team", user: "sam@x.io", hasPat: true };

function render(values: AdoIntegrationValues): string {
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(AdoIntegrationForm, { values }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

function formOf(entries: Record<string, string>): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries(entries)) {
    form.set(name, value);
  }

  return form;
}

it("shows the switch, every field and no required field, no pill and no Connect button, when never set up", () => {
  const html = render(EMPTY);

  assert.match(html, /class="head-switch"/);
  assert.match(html, /name="orgUrl"/);
  assert.match(html, /Not connected: switch on/);
  assert.doesNotMatch(html, /required/);
  assert.doesNotMatch(html, /connection-badge/);
  assert.doesNotMatch(html, />Connect</);
});

it("says connected to the project when on and complete", () => {
  const html = render(FILLED);

  assert.match(html, /Connected to Proj\./);
  assert.match(html, /checked=""/);
});

it("says not connected when switched off, even with every field saved", () => {
  const html = render({ ...FILLED, enabled: false });

  assert.match(html, /Not connected/);
  assert.doesNotMatch(html, /Connected to/);
});

it("needs the fields only while on: off with empty fields passes, on names the missing ones", () => {
  assert.deepEqual(missingAdoFields(formOf({ orgUrl: "x", project: "p", team: "t", user: "u", hasPat: "true" })), []);
  assert.deepEqual(missingAdoFields(formOf({ orgUrl: "x", project: " ", user: "", hasPat: "true" })), ["Project", "Team", "Assigned to"]);
});

it("names the token too when none is saved and none is typed", () => {
  const fields = { orgUrl: "x", project: "p", team: "t", user: "u" };

  assert.deepEqual(missingAdoFields(formOf({ ...fields, hasPat: "false" })), ["Personal access token"]);
  assert.deepEqual(missingAdoFields(formOf({ ...fields, hasPat: "false", pat: "secret" })), []);
});

it("follows the switch as typed in the status line", () => {
  assert.equal(adoStatusLine(EMPTY, true), "Fill in the fields and save to connect.");
  assert.equal(adoStatusLine(FILLED, false), "Save to switch the integration off.");
  assert.equal(adoStatusLine(EMPTY), "Not connected: switch on, fill in the fields and save.");
});
