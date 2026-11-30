import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { installCommand } from "./installCommand";

describe("the command that installs a missing app", () => {
  it("keeps an installed DevHub, which -Apps would remove if it were left out", () => {
    const command = installCommand({ missing: "mcp", installedProfiles: "management", devHubInstalled: "true", vaultFolder: "D:/Vaults/work" });

    assert.equal(command, "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work' -Apps management,mcp,devhub");
  });

  it("keeps an installed SearXNG, which -Apps would remove if it were left out, before DevHub", () => {
    const command = installCommand({ missing: "mcp", installedProfiles: "management,searxng", devHubInstalled: "true", vaultFolder: "D:/Vaults/work" });

    assert.equal(command, "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work' -Apps management,mcp,searxng,devhub");
  });

  it("does not add DevHub while the installer's marker is not set, whatever the profiles name", () => {
    const command = installCommand({ missing: "mcp", installedProfiles: "management,devhub", devHubInstalled: "", vaultFolder: "D:/Vaults/work" });

    assert.equal(command, "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work' -Apps management,mcp");
  });

  it("keeps every app and option installed now and adds the missing one, in the installer's order", () => {
    const command = installCommand({ missing: "mcp", installedProfiles: "sandbox,management,flow", devHubInstalled: "", vaultFolder: "D:/Vaults/work" });

    assert.equal(command, "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work' -Apps management,flow,mcp,sandbox");
  });

  it("leaves out profiles the installer doesn't know, which it keeps on its own", () => {
    const command = installCommand({ missing: "config", installedProfiles: "management, debug", devHubInstalled: "", vaultFolder: "D:/Vaults/work" });

    assert.equal(command, "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work' -Apps management,config");
  });

  // Without a known app the choice can't be repeated: -Apps would drop what is installed, so the checklist asks instead.
  it("leaves -Apps out when the installed profiles name no app", () => {
    assert.equal(installCommand({ missing: "flow", installedProfiles: "", devHubInstalled: "", vaultFolder: "D:/Vaults/work" }), "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work'");
    assert.equal(installCommand({ missing: "flow", installedProfiles: "sandbox", devHubInstalled: "", vaultFolder: "D:/Vaults/work" }), "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work'");
  });

  it("doubles a quote in the vault folder, so PowerShell reads the path as it is", () => {
    const command = installCommand({ missing: "mcp", installedProfiles: "management", devHubInstalled: "", vaultFolder: "D:/Bob's vaults/work" });

    assert.equal(command, "pwsh scripts/install.ps1 -Vaults 'D:/Bob''s vaults/work' -Apps management,mcp");
  });

  it("names a placeholder vault while no vault is known", () => {
    const command = installCommand({ missing: "config", installedProfiles: "flow", devHubInstalled: "", vaultFolder: null });

    assert.equal(command, "pwsh scripts/install.ps1 -Vaults '<vaults folder>/<vault>' -Apps flow,config");
  });
});
