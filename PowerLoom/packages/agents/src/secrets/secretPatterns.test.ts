import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { containsSecret, isSecretFileName, scrubSecrets, SCRUBBED } from "./secretPatterns";

const SECRETS: [string, string][] = [
  ['{ "GITHUB_TOKEN": "ghp_abcdefghijklmnopqrstuvwxyz0123456789" }', "ghp_abcdefghij"],
  ['{ "ADO_PAT": "abcdefghijklmnop1234" }', "abcdefghijklmnop1234"],
  ['ANTHROPIC_API_KEY="sk-ant-api03-abcdefghijklmnop"', "sk-ant-api03"],
  ["ANTHROPIC_API_KEY=abcdefghijklmnop1234567", "abcdefghijklmnop1234567"],
  ["client_secret: 'abcdefghijklmnop1234'", "abcdefghijklmnop1234"],
  ["api_key = \"abcdefghijklmnop1234\"", "abcdefghijklmnop1234"],
  ["git clone https://user:hunter2pass@dev.azure.com/org/_git/repo", "hunter2pass"],
  ["Authorization: Basic dXNlcjpwYXNzd29yZDEyMw==", "dXNlcjpwYXNzd29yZDEyMw"],
  ["Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789", "abcdefghijklmnopqrstuvwxyz"],
  ["Server=db;User Id=u;Password=Sup3rSecret!x;", "Sup3rSecret"],
  ["DefaultEndpointsProtocol=https;AccountKey=abcdEFGH1234abcd==;", "abcdEFGH1234abcd"],
  ["-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\n-----END RSA PRIVATE KEY-----", "MIIEabc"],
  ["aws AKIAABCDEFGHIJKLMNOP", "AKIAABCDEFGHIJKLMNOP"],
  ["slack xoxb-1234567890-abcdefghij", "xoxb-1234567890"],
  ["jwt eyJhbGciOiJIUzI1NiJ9abcdef.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc", "eyJzdWIiOiIx"],
];

describe("secret text", () => {
  for (const [text, secret] of SECRETS) {
    it(`finds and scrubs ${text.slice(0, 40).replaceAll("\n", " ")}…`, () => {
      assert.equal(containsSecret(text), true);
      assert.doesNotMatch(scrubSecrets(text), new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.ok(scrubSecrets(text).includes(SCRUBBED));
    });
  }

  it("takes ordinary prose and code for none, and scrubs nothing of it", () => {
    for (const text of ["Set the password in the vault; never commit a token.", "const apiKey = process.env.API_KEY;", "path: \"src/some/long/folder/name\"", "GITHUB_TOKEN=${{ secrets.TOKEN }}", "Basic usage of the tool", "see https://example.com/docs/page"]) {
      assert.equal(containsSecret(text), false, text);
      assert.equal(scrubSecrets(text), text);
    }
  });

  it("scrubs a secret that sits inside a longer text and keeps the rest", () => {
    assert.equal(scrubSecrets("run failed. token=\"abcdefghijklmnopqrstuvwx\" then retry"), `run failed. ${SCRUBBED} then retry`);
  });
});

describe("scrubSecrets on long dotted text", () => {
  it("finishes fast on a text of 40,000 characters of a.a.a", () => {
    for (const text of ["a.".repeat(20_000), "A_".repeat(20_000), "a-".repeat(20_000), "A_".repeat(20_000) + "TOKEN"]) {
      const started = performance.now();

      scrubSecrets(text);
      assert.ok(performance.now() - started < 200);
    }
  });
});

describe("secret file names", () => {
  it("knows the files that keep sign-ins, but not example env files", () => {
    for (const name of [".env", ".env.local", "id.key", "cert.pem", "appsettings.Production.json", "secrets.json", ".credentials.json", "settings.local.json", ".mcp.json", ".npmrc", "nuget.config", "NuGet.Config", "auth.json"]) {
      assert.equal(isSecretFileName(name), true, name);
    }

    for (const name of [".env.sample", ".env.example", "keys.md", "appsettings.json", "package.json"]) {
      assert.equal(isSecretFileName(name), false, name);
    }
  });
});
