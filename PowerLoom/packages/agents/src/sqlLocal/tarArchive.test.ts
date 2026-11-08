import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { tarOf } from "./tarArchive";

interface Member {
  path: string;
  type: string;
  content: string;
}

// A small reader of ustar, independent of the writer: header fields, the checksum, the padded content.
function membersOf(archive: Uint8Array): Member[] {
  const buffer = Buffer.from(archive);
  const members: Member[] = [];
  let offset = 0;

  while (offset + 512 <= buffer.length && buffer[offset] !== 0) {
    const header = buffer.subarray(offset, offset + 512);
    const size = parseInt(header.subarray(124, 135).toString("latin1"), 8);
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const name = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");

    assert.equal(checksumOf(header), parseInt(header.subarray(148, 154).toString("latin1"), 8));
    members.push({ path: prefix ? `${prefix}/${name}` : name, type: String.fromCharCode(header[156]), content: buffer.subarray(offset + 512, offset + 512 + size).toString("utf8") });
    offset += 512 + Math.ceil(size / 512) * 512;
  }

  return members;
}

function checksumOf(header: Buffer): number {
  const copy = Buffer.from(header);

  copy.fill(0x20, 148, 156);

  return copy.reduce((sum, byte) => sum + byte, 0);
}

describe("tarOf", () => {
  it("writes the folders first, then each file with its text", () => {
    const archive = tarOf([
      { path: "01-schema-pre.sql", content: "CREATE TABLE t (id int);" },
      { path: "02-data/001-dbo.t.sql", content: "INSERT t VALUES (1);" },
      { path: "snapshot.json", content: "{}\n" },
    ]);

    assert.deepEqual(membersOf(archive), [
      { path: "02-data/", type: "5", content: "" },
      { path: "01-schema-pre.sql", type: "0", content: "CREATE TABLE t (id int);" },
      { path: "02-data/001-dbo.t.sql", type: "0", content: "INSERT t VALUES (1);" },
      { path: "snapshot.json", type: "0", content: "{}\n" },
    ]);
  });

  it("keeps non-ASCII text intact and pads to whole blocks ending in two empty ones", () => {
    const archive = tarOf([{ path: "a.sql", content: "INSERT N'Zażółć' ;" }]);

    assert.equal(archive.length % 512, 0);
    assert.equal(archive.length, 512 + 512 + 1024);
    assert.equal(membersOf(archive)[0].content, "INSERT N'Zażółć' ;");
  });

  it("gives the same bytes for the same files", () => {
    const files = [{ path: "a.sql", content: "x" }];

    assert.deepEqual(tarOf(files), tarOf(files));
  });

  it("splits a path longer than 100 bytes into the header's prefix and name", () => {
    const path = `02-data/${"a".repeat(60)}/${"b".repeat(60)}.sql`;

    const members = membersOf(tarOf([{ path, content: "x" }]));

    assert.equal(members[members.length - 1].path, path);
  });

  it("refuses a path that fits no header", () => {
    assert.throws(() => tarOf([{ path: `${"c".repeat(120)}.sql`, content: "x" }]), /does not fit a tar header/);
  });

  it("is an archive the system tar lists", (context) => {
    const archive = tarOf([{ path: "02-data/001-dbo.t.sql", content: "INSERT t VALUES (1);" }, { path: "snapshot.json", content: "{}" }]);

    const listing = spawnSync("tar", ["-tf", "-"], { input: Buffer.from(archive) });

    if (listing.error) {
      context.skip("no tar on this machine");

      return;
    }

    assert.equal(listing.status, 0, listing.stderr.toString());
    assert.deepEqual(listing.stdout.toString().split(/\r?\n/).filter((line) => line), ["02-data/", "02-data/001-dbo.t.sql", "snapshot.json"]);
  });
});
