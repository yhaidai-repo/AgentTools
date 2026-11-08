import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateBackupId, validateDatabase, bracketed, stringLiteral, tableReference } from "./sqlIdentifiers";
import { backupVolumeOf, containerNameOf, dataVolumeOf, instanceOfLabel, labelKeyOf, labelValueOf, validateInstance, vaultLabelKeyOf } from "./sqlLocalNames";
import { sqlPasswordOf } from "./sqlPassword";

describe("instance names", () => {
  it("accepts lowercase letters, digits and dashes", () => {
    assert.deepEqual(validateInstance("shop-1", "main"), { ok: true, value: { vault: "shop-1", name: "main" } });
  });

  it("refuses everything else, naming the offender", () => {
    const refusals = ["-shop", "Shop", "shop_1", "a".repeat(32), "", "shop/main", "../x"].map((vault) => validateInstance(vault, "main"));

    refusals.forEach((outcome) => assert.equal(outcome.ok, false));
    assert.match(JSON.stringify(validateInstance("fine", "Bad Name")), /Bad Name/);
  });

  it("names the container, the two volumes and the label from the vault and the instance", () => {
    const instance = { vault: "shop", name: "main" };

    assert.equal(containerNameOf("", instance), "powerloom-sql-shop-main");
    assert.equal(dataVolumeOf("", instance), "powerloom-sql-data-shop-main");
    assert.equal(backupVolumeOf("", instance), "powerloom-sql-backup-shop-main");
    assert.equal(labelValueOf(instance), "shop/main");
    assert.equal(labelKeyOf(""), "powerloom.sql-local");
    assert.equal(vaultLabelKeyOf(""), "powerloom.sql-local.vault");
  });

  it("leads the container, the volumes and the label keys with the owner prefix", () => {
    const instance = { vault: "shop", name: "main" };

    assert.equal(containerNameOf("flowdev-", instance), "flowdev-powerloom-sql-shop-main");
    assert.equal(dataVolumeOf("flowdev-", instance), "flowdev-powerloom-sql-data-shop-main");
    assert.equal(backupVolumeOf("flowdev-", instance), "flowdev-powerloom-sql-backup-shop-main");
    assert.equal(labelKeyOf("flowdev-"), "flowdev-powerloom.sql-local");
    assert.equal(vaultLabelKeyOf("flowdev-"), "flowdev-powerloom.sql-local.vault");
  });

  it("reads an instance back from a label value, and nothing from a value that isn't one", () => {
    assert.deepEqual(instanceOfLabel("shop/main"), { vault: "shop", name: "main" });
    assert.equal(instanceOfLabel("shop"), null);
    assert.equal(instanceOfLabel("a/b/c"), null);
    assert.equal(instanceOfLabel("Shop/main"), null);
    assert.equal(instanceOfLabel(undefined), null);
  });
});

describe("the SA password", () => {
  it("is 32 characters of letters and digits, the same for the same token and container", () => {
    const password = sqlPasswordOf("token", "powerloom-sql-shop-main");

    assert.match(password, /^[A-Za-z0-9]{32}$/);
    assert.equal(sqlPasswordOf("token", "powerloom-sql-shop-main"), password);
  });

  it("meets SQL Server's policy of three character kinds", () => {
    const password = sqlPasswordOf("token", "powerloom-sql-shop-main");

    assert.match(password, /[A-Z]/);
    assert.match(password, /[a-z]/);
    assert.match(password, /[0-9]/);
  });

  it("differs by token and by container", () => {
    const password = sqlPasswordOf("token", "powerloom-sql-shop-main");

    assert.notEqual(sqlPasswordOf("other", "powerloom-sql-shop-main"), password);
    assert.notEqual(sqlPasswordOf("token", "powerloom-sql-shop-other"), password);
  });
});

describe("database names and identifiers", () => {
  it("accepts a plain database name and refuses quotes, spaces, dots and the system databases", () => {
    assert.equal(validateDatabase("Shop_Local-2").ok, true);
    ["a b", "a'b", "a]b", "a.b", "-a", "", "x".repeat(65), "master", "TempDB", "msdb", "model"].forEach((name) => assert.equal(validateDatabase(name).ok, false, name));
  });

  it("accepts a backup id and refuses a path", () => {
    assert.equal(validateBackupId("20261108T101500-a1b2").ok, true);
    assert.equal(validateBackupId("template-Shop").ok, true);
    ["../x", "a/b", "a b", "", ".hidden"].forEach((id) => assert.equal(validateBackupId(id).ok, false, id));
  });

  it("quotes identifiers and strings", () => {
    assert.equal(bracketed("a]b"), "[a]]b]");
    assert.equal(stringLiteral("it's"), "N'it''s'");
    assert.equal(tableReference("m.User"), "[m].[User]");
    assert.equal(tableReference("Plain"), "[dbo].[Plain]");
    assert.equal(tableReference("m.we]ird.name"), "[m].[we]]ird.name]");
  });
});
