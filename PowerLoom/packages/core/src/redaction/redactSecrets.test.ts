import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { redactSecrets } from "./redactSecrets";

const FOLDERS = [
  { hostRoot: "D:\\Notes", mount: "/vaults" },
  { hostRoot: "D:/Code/", mount: "/repos" },
];

const redacted = (text: string) => redactSecrets(text, FOLDERS);

// Made-up values in each shape, put together here so no scanner reads this file as holding a real key.
const fake = (prefix: string, length = 24) => `${prefix}${"a1B2".repeat(length / 4)}`;

describe("redactSecrets", () => {
  it("masks passwords as redactPasswords does", () => {
    assert.equal(redacted("Server=db;Password=abc123;Encrypt=True"), "Server=db;Password=***;Encrypt=True");
  });

  it("masks a bearer token and keeps the word", () => {
    assert.equal(redacted(`Authorization: Bearer ${fake("tok.")}`), "Authorization: Bearer ***");
  });

  it("masks API keys and tokens by their prefix", () => {
    const keys = [fake("sk-"), fake("sk-ant-api03-"), fake("ghp_"), fake("gho_"), fake("ghu_"), fake("ghs_"), fake("ghr_"), fake("github_pat_"), fake("xoxb-"), fake("xoxa-"), fake("xoxp-"), fake("xoxr-"), `AKIA${"ABCD1234".repeat(2)}`];

    assert.deepEqual(keys.map((key) => redacted(`key ${key} refused`)).filter((line) => line !== "key *** refused"), []);
  });

  it("masks a JWT", () => {
    const jwt = [fake("eyJ", 12), fake("eyJ", 12), fake("sig-", 12)].join(".");

    assert.equal(redacted(`token ${jwt} expired`), "token *** expired");
  });

  it("masks storage keys, shared access signatures and a SAS URL's signature", () => {
    assert.equal(redacted("AccountName=logs;AccountKey=abc+def/ghi==;EndpointSuffix=x"), "AccountName=logs;AccountKey=***;EndpointSuffix=x");
    assert.equal(redacted("SharedAccessSignature=sv=2024&sig=abc%3D;Other=1"), "SharedAccessSignature=***;Other=1");
    assert.equal(redacted("Endpoint=sb://x/;SharedAccessKey=abc123="), "Endpoint=sb://x/;SharedAccessKey=***");
    assert.equal(redacted("GET https://x.blob.example/f?sv=1&sig=abc%2F&se=2"), "GET https://x.blob.example/f?sv=1&sig=***&se=2");
  });

  it("masks the password of a URL, an @ in it included", () => {
    assert.equal(redacted("connect postgres://app:p@ss:word@db:5432/powerloom failed"), "connect postgres://app:***@db:5432/powerloom failed");
  });

  it("names the host folders, whatever the slashes and letter case", () => {
    assert.equal(redacted("ENOENT D:\\Notes\\work\\a.md"), "ENOENT <vaults>\\work\\a.md");
    assert.equal(redacted("d:/notes/work and D:\\\\Code\\\\app\\\\x.ts"), "<vaults>/work and <repos>\\\\app\\\\x.ts");
    assert.equal(redacted("no folder D:/Code."), "no folder <repos>.");
  });

  it("names a folder inside another by the inner one, and reads a Linux root", () => {
    const folders = [
      { hostRoot: "/home/sam", mount: "/repos" },
      { hostRoot: "/home/sam/vaults", mount: "/vaults" },
    ];

    assert.equal(redactSecrets("/home/sam/vaults/a and /home/sam/app", folders), "<vaults>/a and <repos>/app");
  });

  it("leaves other folders and ordinary text alone", () => {
    const text = "D:/Notes2/a, D:/Notes.old/b, task-runner, disk-usage-report-of-the-week, a bearer token, https://example.com:8080/a@b, http://localhost:3000?mail=a@b";

    assert.equal(redacted(text), text);
  });
});
