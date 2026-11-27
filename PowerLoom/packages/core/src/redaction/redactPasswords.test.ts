import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { redactPasswords } from "./redactPasswords";

describe("redactPasswords", () => {
  it("masks a quoted password in a script", () => {
    assert.equal(redactPasswords("CREATE LOGIN app WITH PASSWORD = 'Hunter2!x'; GO"), "CREATE LOGIN app WITH PASSWORD = ***; GO");
  });

  it("masks a unicode-prefixed value with doubled quotes inside", () => {
    assert.equal(redactPasswords("ALTER LOGIN app WITH PASSWORD = N'it''s secret'"), "ALTER LOGIN app WITH PASSWORD = ***");
  });

  it("masks the value of a connection string up to the next semicolon", () => {
    assert.equal(redactPasswords("Server=db,1433;User ID=sa;Password=abc123XYZ;TrustServerCertificate=True"), "Server=db,1433;User ID=sa;Password=***;TrustServerCertificate=True");
  });

  it("masks pwd and any letter case", () => {
    assert.equal(redactPasswords("pwd=abc;PassWord:xyz"), "pwd=***;PassWord:***");
  });

  it("masks a quoted value that the cut of the request left unterminated", () => {
    assert.equal(redactPasswords("CREATE LOGIN a WITH PASSWORD = 'Hunter2!x and so"), "CREATE LOGIN a WITH PASSWORD = ***");
  });

  it("masks a JSON-style key", () => {
    assert.equal(redactPasswords('{"password": "abc"}'), '{"password": ***}');
  });

  it("leaves text without a password alone, including words that only contain the word", () => {
    const text = "SELECT password_hash, LastPasswordChange FROM dbo.Users";

    assert.equal(redactPasswords(text), text);
  });
});
