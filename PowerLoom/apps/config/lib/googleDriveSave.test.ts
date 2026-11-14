import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { googleDriveSaveBody } from "./googleDriveSave";

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries(fields)) {
    form.append(name, value);
  }

  return form;
}

describe("googleDriveSaveBody", () => {
  it("sends a flip of the switch with the saved client ID and no secret, so the client and the sign-in stay", () => {
    assert.deepEqual(googleDriveSaveBody(formOf({ clientId: "1055-abc.apps.googleusercontent.com" })), { enabled: false, clientId: "1055-abc.apps.googleusercontent.com", clientSecret: null });
    assert.deepEqual(googleDriveSaveBody(formOf({ clientId: "1055-abc.apps.googleusercontent.com", enabled: "on" })), { enabled: true, clientId: "1055-abc.apps.googleusercontent.com", clientSecret: null });
  });

  it("keeps Drive on when the client's Save sends the switch as it is", () => {
    assert.deepEqual(googleDriveSaveBody(formOf({ enabled: "on", clientId: " new-id ", clientSecret: "GOCSPX-1" })), { enabled: true, clientId: "new-id", clientSecret: "GOCSPX-1" });
  });
});
