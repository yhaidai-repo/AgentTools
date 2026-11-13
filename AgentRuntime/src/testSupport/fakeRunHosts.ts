import type { FileHost } from "../models/FileHost";
import type { FileResult } from "../models/FileResult";
import type { ShellHost } from "../models/ShellHost";
import type { ShellHostCall } from "../models/ShellHostCall";
import type { ShellRouted } from "../models/ShellRouted";

/** A shell host that records its calls and answers from `answer` (an empty success by default); the sandbox in a test that has none. */
export class FakeShellHost implements ShellHost {
  readonly calls: ShellHostCall[] = [];

  constructor(private readonly answer: (call: ShellHostCall) => ShellRouted | Promise<ShellRouted> = () => ({ exitCode: 0, output: "" })) {}

  async run(call: ShellHostCall): Promise<ShellRouted> {
    this.calls.push(call);

    return this.answer(call);
  }
}

/** A file host over a map of absolute paths to texts, with the sandbox's wording where a test reads it. */
export class FakeFileHost implements FileHost {
  readonly files = new Map<string, string>();
  readonly calls: string[] = [];

  async read(path: string, window: { offset?: number; limit?: number }): Promise<FileResult> {
    this.calls.push(`read ${path}`);

    const content = this.files.get(path);

    if (content === undefined) {
      return { ok: false, reason: `${path} doesn't exist` };
    }

    const first = window.offset ?? 1;
    const lines = content.split("\n").slice(first - 1, window.limit === undefined ? undefined : first - 1 + window.limit);

    return { ok: true, text: lines.map((line, index) => `${first + index}\t${line}`).join("\n") };
  }

  async edit(path: string, edit: { oldString: string; newString: string; replaceAll: boolean }): Promise<FileResult> {
    this.calls.push(`edit ${path}`);

    const content = this.files.get(path);

    if (content === undefined || !content.includes(edit.oldString)) {
      return { ok: false, reason: `${path}: old_string was not found` };
    }

    this.files.set(path, edit.replaceAll ? content.split(edit.oldString).join(edit.newString) : content.replace(edit.oldString, edit.newString));

    return { ok: true, text: `Edited ${path}.` };
  }

  async write(path: string, content: string): Promise<FileResult> {
    this.calls.push(`write ${path}`);
    this.files.set(path, content);

    return { ok: true, text: `Wrote ${path} (${content.length} bytes).` };
  }
}
