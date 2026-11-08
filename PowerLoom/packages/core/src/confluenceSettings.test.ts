import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { confluenceProblem, isConfluenceActive, readConfluenceView, readEffectiveConfluence, readLegacyConfluence } from "./confluenceSettings";

// The config table as one key → value map; a select answers the row of the key it asks for.
function dbOf(store: Map<string, unknown>): PowerLoomDb {
  const keyOf = (condition: Parameters<PgDialect["sqlToQuery"]>[0]) => new PgDialect().sqlToQuery(condition).params[0] as string;

  return { select: () => ({ from: () => ({ where: async (condition: Parameters<PgDialect["sqlToQuery"]>[0]) => (store.has(keyOf(condition)) ? [{ key: keyOf(condition), value: store.get(keyOf(condition)) }] : []) }) }) } as unknown as PowerLoomDb;
}

const OWN = { enabled: true, site: "https://own.atlassian.net", email: "own@example.test", apiToken: "own-token" };
const ENV = { CONFLUENCE_SITE: "https://env.atlassian.net/", CONFLUENCE_EMAIL: "env@example.test", CONFLUENCE_API_TOKEN: "env-token" };

describe("a vault's Confluence settings", () => {
  it("are the vault's own once saved, whatever the .env says", async () => {
    const db = dbOf(new Map([["vault:work:confluence", OWN]]));

    assert.deepEqual(await readEffectiveConfluence(db, "work", ENV), OWN);
  });

  it("fall back to the old account (the .env token, the site and email) while the vault saved nothing", async () => {
    const effective = await readEffectiveConfluence(dbOf(new Map()), "work", ENV);

    assert.deepEqual(effective, { enabled: true, site: "https://env.atlassian.net", email: "env@example.test", apiToken: "env-token" });
    assert.equal(isConfluenceActive(effective), true);
  });

  it("put what the old global settings saved over the .env defaults, and the API's report over the process's env", async () => {
    const store = new Map<string, unknown>([["operations", { confluenceSite: "https://saved.atlassian.net", confluenceEmail: "saved@example.test" }], ["confluence", { email: "api@example.test", site: "https://api.atlassian.net", tokenSet: true }]]);

    const saved = await readLegacyConfluence(dbOf(store), ENV);
    const reported = await readLegacyConfluence(dbOf(new Map([["confluence", store.get("confluence")]])), {});

    assert.deepEqual([saved.settings.site, saved.settings.email], ["https://saved.atlassian.net", "saved@example.test"]);
    assert.deepEqual([reported.settings.site, reported.settings.email, reported.tokenSet], ["https://api.atlassian.net", "api@example.test", true]);
  });

  it("stay off for a vault that saved them off, even with a complete account", async () => {
    const db = dbOf(new Map([["vault:work:confluence", { ...OWN, enabled: false }]]));
    const effective = await readEffectiveConfluence(db, "work", ENV);

    assert.equal(isConfluenceActive(effective), false);
    assert.equal(confluenceProblem(effective, "work"), "Confluence is off for work: switch it on in Configuration → Integrations.");
  });

  it("say what is missing while the vault's integration is on but incomplete", () => {
    const missingToken = { ...OWN, apiToken: "" };
    const plainSite = { ...OWN, site: "http://own.atlassian.net" };

    assert.match(confluenceProblem(missingToken, "work") ?? "", /^Confluence of work is incomplete/);
    assert.match(confluenceProblem(plainSite, "work") ?? "", /^Confluence of work is incomplete/);
    assert.equal(confluenceProblem(OWN, "work"), null);
  });
});

describe("the Confluence view of a vault", () => {
  it("never carries the token, only whether one is saved", async () => {
    const view = await readConfluenceView(dbOf(new Map([["vault:work:confluence", OWN]])), "work", ENV);

    assert.deepEqual(view, { enabled: true, site: "https://own.atlassian.net", email: "own@example.test", hasToken: true, usesFallback: false });
    assert.equal(JSON.stringify(view).includes("own-token"), false);
  });

  it("says the old account applies while the vault saved nothing, with its token reported as set", async () => {
    const view = await readConfluenceView(dbOf(new Map([["confluence", { email: "api@example.test", site: "https://api.atlassian.net", tokenSet: true }]])), "work", {});

    assert.deepEqual(view, { enabled: true, site: "https://api.atlassian.net", email: "api@example.test", hasToken: true, usesFallback: true });
  });

  it("has no token when neither the vault nor the old account has one", async () => {
    const view = await readConfluenceView(dbOf(new Map([["vault:work:confluence", { ...OWN, apiToken: "" }]])), "work", ENV);

    assert.equal(view.hasToken, false);
  });
});
