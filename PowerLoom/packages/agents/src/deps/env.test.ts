import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { gitRetryFromEnv, repoGitAuth, searxngInstalled } from "./env";

const basic = (text: string) => `Authorization: Basic ${Buffer.from(text).toString("base64")}`;

describe("repoGitAuth", () => {
  it("signs every host in with the ADO token and github.com with the GitHub token alone", () => {
    assert.deepEqual(repoGitAuth("ado-pat", "gh-token"), [
      `http.extraHeader=${basic(":ado-pat")}`,
      "http.https://github.com/.extraHeader=",
      `http.https://github.com/.extraHeader=${basic("x-access-token:gh-token")}`,
    ]);
  });

  it("leaves out what the vault has no token for", () => {
    assert.deepEqual(repoGitAuth("", ""), []);
    assert.deepEqual(repoGitAuth("ado-pat", ""), [`http.extraHeader=${basic(":ado-pat")}`]);
  });
});

describe("gitRetryFromEnv", () => {
  afterEach(() => {
    delete process.env.GIT_RETRY_ATTEMPTS;
    delete process.env.GIT_RETRY_FIRST_DELAY_SECONDS;
  });

  it("reads the tries and the first wait in seconds", () => {
    process.env.GIT_RETRY_ATTEMPTS = "6";
    process.env.GIT_RETRY_FIRST_DELAY_SECONDS = "2";

    assert.deepEqual(gitRetryFromEnv(), { attempts: 6, firstDelayMs: 2000 });
  });

  it("keeps the runtime's default for an unset, non-whole or out-of-range value", () => {
    assert.deepEqual(gitRetryFromEnv(), { attempts: 4, firstDelayMs: 10_000 });

    process.env.GIT_RETRY_ATTEMPTS = "40";
    process.env.GIT_RETRY_FIRST_DELAY_SECONDS = "2.5";

    assert.deepEqual(gitRetryFromEnv(), { attempts: 4, firstDelayMs: 10_000 });

    process.env.GIT_RETRY_ATTEMPTS = "many";
    process.env.GIT_RETRY_FIRST_DELAY_SECONDS = "-1";

    assert.deepEqual(gitRetryFromEnv(), { attempts: 4, firstDelayMs: 10_000 });
  });

  it("drops the tries whose waits would add up to more than five minutes", () => {
    process.env.GIT_RETRY_ATTEMPTS = "6";
    process.env.GIT_RETRY_FIRST_DELAY_SECONDS = "60";

    assert.deepEqual(gitRetryFromEnv(), { attempts: 3, firstDelayMs: 60_000 });
  });
});

describe("searxngInstalled", () => {
  const saved = process.env.SEARXNG_URL;

  afterEach(() => {
    if (saved === undefined) {
      delete process.env.SEARXNG_URL;
    } else {
      process.env.SEARXNG_URL = saved;
    }
  });

  it("is true while the address is unset, as on a host that never passed it or an .env from before the choice", () => {
    delete process.env.SEARXNG_URL;

    assert.equal(searxngInstalled(), true);
  });

  it("is true with an address, and false when it is set but empty, which is how the install says it is off", () => {
    process.env.SEARXNG_URL = "http://searxng:8080";
    assert.equal(searxngInstalled(), true);

    process.env.SEARXNG_URL = "";
    assert.equal(searxngInstalled(), false);

    process.env.SEARXNG_URL = "   ";
    assert.equal(searxngInstalled(), false);
  });
});
