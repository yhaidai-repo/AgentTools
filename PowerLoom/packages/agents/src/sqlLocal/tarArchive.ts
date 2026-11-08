import type { TarEntry } from "./models/TarEntry";

const BLOCK_BYTES = 512;
const MAX_NAME_BYTES = 100;
const MAX_PREFIX_BYTES = 155;

// A ustar archive of text files, built in memory: parent folders first, no owner and a fixed time, so the same files give the
// same bytes. A path that does not fit a ustar header is refused.
export function tarOf(entries: TarEntry[]): Uint8Array<ArrayBuffer> {
  const folders = foldersOf(entries).map((folder) => folderBlocks(folder));
  const files = entries.map((entry) => fileBlocks(entry));
  const end = Buffer.alloc(2 * BLOCK_BYTES);

  return new Uint8Array(Buffer.concat([...folders.flat(), ...files.flat(), end]));
}

function foldersOf(entries: TarEntry[]): string[] {
  const parents = entries.flatMap((entry) => parentsOf(entry.path));

  return [...new Set(parents)];
}

function parentsOf(path: string): string[] {
  const segments = path.split("/").slice(0, -1);

  return segments.map((_, index) => `${segments.slice(0, index + 1).join("/")}/`);
}

function folderBlocks(path: string): Buffer[] {
  return [header(path, 0, "5")];
}

function fileBlocks(entry: TarEntry): Buffer[] {
  const content = Buffer.from(entry.content, "utf8");
  const padding = Buffer.alloc((BLOCK_BYTES - (content.length % BLOCK_BYTES)) % BLOCK_BYTES);

  return [header(entry.path, content.length, "0"), content, padding];
}

function header(path: string, size: number, type: "0" | "5"): Buffer {
  const block = Buffer.alloc(BLOCK_BYTES);
  const { name, prefix } = splitPath(path);

  block.write(name, 0, "utf8");
  writeOctal(block, 100, 8, type === "5" ? 0o755 : 0o644);
  writeOctal(block, 108, 8, 0);
  writeOctal(block, 116, 8, 0);
  writeOctal(block, 124, 12, size);
  writeOctal(block, 136, 12, 0);
  block.fill(0x20, 148, 156);
  block.write(type, 156, "latin1");
  block.write("ustar\0", 257, "latin1");
  block.write("00", 263, "latin1");
  block.write(prefix, 345, "utf8");
  block.write(`${checksumOf(block).toString(8).padStart(6, "0")}\0 `, 148, "latin1");

  return block;
}

function writeOctal(block: Buffer, offset: number, length: number, value: number): void {
  block.write(`${value.toString(8).padStart(length - 1, "0")}\0`, offset, "latin1");
}

function checksumOf(block: Buffer): number {
  return block.reduce((sum, byte) => sum + byte, 0);
}

// A long path goes in the header's name and prefix fields, split at a slash.
function splitPath(path: string): { name: string; prefix: string } {
  if (Buffer.byteLength(path) <= MAX_NAME_BYTES) {
    return { name: path, prefix: "" };
  }

  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  const slashes = [...trimmed.matchAll(/\//g)].map((match) => match.index!);
  const at = slashes.find((index) => fitsSplit(trimmed, index));

  if (at === undefined) {
    throw new Error(`The path ${path} does not fit a tar header.`);
  }

  return { name: path.slice(at + 1), prefix: path.slice(0, at) };
}

function fitsSplit(path: string, slash: number): boolean {
  return Buffer.byteLength(path.slice(slash + 1)) < MAX_NAME_BYTES && Buffer.byteLength(path.slice(0, slash)) <= MAX_PREFIX_BYTES;
}
