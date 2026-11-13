import { Buffer } from "node:buffer";
import { WORKSPACE, type EditApplied, type EditRequest, type FileRead, type FileWritten, type PatchApplied, type ReadFileRequest, type WriteFileRequest } from "@powerloom/sandbox";
import { editText } from "../edit/editText";
import type { FileStore } from "../models/FileStore";
import type { Outcome } from "../models/Outcome";
import type { PatchOperation } from "../models/PatchOperation";
import { PatchApplier } from "../patch/PatchApplier";
import { PatchParser } from "../patch/PatchParser";
import { numberedLines } from "./numberedLines";
import { workspacePath } from "./workspacePath";

const MAX_WRITE_BYTES = 1024 * 1024;

// The sandbox's file tools: a patch (Codex's format), a string edit (Claude's Edit), a whole-file write and a numbered read. `roots` are the folders they may
// touch: /workspace, and the run's worktree where one is mounted, so the file tools of a run never use a file call of the runner.
export class FileEditor {
  constructor(
    private readonly files: FileStore,
    private readonly roots: readonly string[] = [WORKSPACE],
  ) {}

  async applyPatch(patch: string): Promise<Outcome<PatchApplied>> {
    const parsed = PatchParser.parse(patch);

    if (!parsed.ok) {
      return parsed;
    }

    const operations = inWorkspace(parsed.value, this.roots);

    if (!operations.ok) {
      return operations;
    }

    const applied = await new PatchApplier(this.files).apply(operations.value);

    return applied.ok ? { ok: true, value: { changed: applied.value } } : applied;
  }

  /** A file as the sandbox user reads it (a link is followed inside the container, so it can only lead to what a command there could read), numbered by line. */
  async read(request: ReadFileRequest): Promise<Outcome<FileRead>> {
    const path = workspacePath(request.path, this.roots);

    if (!path.ok) {
      return path;
    }

    return refusedOnError(async () => {
      const content = await this.files.read(path.value);

      return content === null ? { ok: false, reason: `${path.value} doesn't exist` } : { ok: true, value: { path: path.value, ...numberedLines(content, request.offset, request.limit) } };
    });
  }

  async edit(request: EditRequest): Promise<Outcome<EditApplied>> {
    const path = workspacePath(request.path, this.roots);

    if (!path.ok) {
      return path;
    }

    return refusedOnError(() => this.editFile(path.value, request));
  }

  async writeFile(request: WriteFileRequest): Promise<Outcome<FileWritten>> {
    const path = workspacePath(request.path, this.roots);
    const bytes = Buffer.byteLength(request.content, "utf8");

    if (!path.ok) {
      return path;
    }

    if (bytes > MAX_WRITE_BYTES) {
      return { ok: false, reason: `The content is ${bytes} bytes, more than ${MAX_WRITE_BYTES}: write it in parts or generate it with a command` };
    }

    return refusedOnError(async () => {
      await this.files.write(path.value, request.content);

      return { ok: true, value: { path: path.value, bytes } };
    });
  }

  private async editFile(path: string, request: EditRequest): Promise<Outcome<EditApplied>> {
    const content = await this.files.read(path);

    if (content === null) {
      return { ok: false, reason: `${path} doesn't exist: create it with write_file` };
    }

    const edited = editText(content, request.oldString, request.newString, request.replaceAll);

    if (!edited.ok) {
      return { ok: false, reason: `${path}: ${edited.reason}` };
    }

    await this.files.write(path, edited.value.content);

    return { ok: true, value: edited.value.applied };
  }
}

// A file the sandbox user cannot read or write (a read-only mount, a file too large, no permission) is a refusal the agent reads, not a failure of the service.
async function refusedOnError<T>(action: () => Promise<Outcome<T>>): Promise<Outcome<T>> {
  try {
    return await action();
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

// Every path of the patch as an absolute workspace path; one outside it refuses the whole patch.
function inWorkspace(operations: PatchOperation[], roots: readonly string[]): Outcome<PatchOperation[]> {
  const resolved: PatchOperation[] = [];

  for (const operation of operations) {
    const one = resolvedOperation(operation, roots);

    if (!one.ok) {
      return one;
    }

    resolved.push(one.value);
  }

  return { ok: true, value: resolved };
}

function resolvedOperation(operation: PatchOperation, roots: readonly string[]): Outcome<PatchOperation> {
  const path = workspacePath(operation.path, roots);
  const moveTo = operation.kind === "update" && operation.moveTo !== null ? workspacePath(operation.moveTo, roots) : null;

  if (!path.ok) {
    return path;
  }

  if (moveTo && !moveTo.ok) {
    return moveTo;
  }

  if (operation.kind !== "update") {
    return { ok: true, value: { ...operation, path: path.value } };
  }

  return { ok: true, value: { ...operation, path: path.value, moveTo: moveTo ? moveTo.value : null } };
}
