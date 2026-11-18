const TAR_BLOCK = 512;
const NAME_CHARS = 100;
const SIZE_OFFSET = 124;
const SIZE_CHARS = 12;

// The file names in a tar (several archives one after the other included), sorted: what a sandbox copy would unpack.
export async function tarMembersOf(tar: ReadableStream<Uint8Array>): Promise<string[]> {
  const bytes = Buffer.from(await new Response(tar).arrayBuffer());
  const names: string[] = [];

  // Archives written one after the other: the zero blocks between them are skipped, as tar -i does.
  for (let offset = 0; offset + TAR_BLOCK <= bytes.length;) {
    if (bytes[offset] === 0) {
      offset += TAR_BLOCK;

      continue;
    }

    names.push(bytes.subarray(offset, offset + NAME_CHARS).toString("utf8").replace(/\0.*$/s, ""));
    offset += TAR_BLOCK * (1 + Math.ceil(sizeAt(bytes, offset) / TAR_BLOCK));
  }

  return names.filter((name) => !name.endsWith("/") && !name.includes("PaxHeader") && name !== "pax_global_header").map((name) => name.replace(/^\.\//, "")).sort();
}

function sizeAt(bytes: Buffer, offset: number): number {
  return Number.parseInt(bytes.subarray(offset + SIZE_OFFSET, offset + SIZE_OFFSET + SIZE_CHARS).toString("utf8").trim() || "0", 8);
}
