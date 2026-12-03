import { createHash } from "node:crypto";

const LENGTH = 12;
const MACHINE_LINE = /^(- Last result:.*|<!-- powerloom-case:[0-9a-f]{12} -->\s*)$/;

// A case's version, the `basedOn` of a run's change: exactly as the API's TestCaseVersion computes it. The record text (heading to the next `#`-`###`
// heading, trimmed) with LF line endings, without the machine-owned `Last result` line and identity marker, trimmed; the first 12 hex characters of
// the sha256 of its UTF-8 bytes. A new result is no change; any other edit is.
export function testCaseVersion(recordText: string): string {
  const lines = recordText.replaceAll("\r\n", "\n").split("\n").filter((line) => !MACHINE_LINE.test(line));
  const canonical = lines.join("\n").trim();

  return createHash("sha256").update(canonical, "utf8").digest("hex").slice(0, LENGTH);
}
