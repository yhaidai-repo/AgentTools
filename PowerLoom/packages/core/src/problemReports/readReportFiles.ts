import { MAX_ATTACHMENT_BYTES } from "../attachablePath";
import type { AttachmentFile } from "../models/AttachmentFile";
import type { HostFolder } from "../models/HostFolder";
import type { Outcome } from "../models/Outcome";
import { readHostFile } from "../readHostFile";
import { REPORT_LIMITS } from "./problemReportLimits";

// What PowerLoom's drafts endpoint takes (ProblemReportFileRules), and the name it keeps for the report itself.
const MEDIA_TYPES = new Set(["image/png", "image/jpeg", "text/plain", "application/json"]);
const REPORT_FILE = "report.json";
const CONTROL_CHARACTER = /\p{Cc}/u;

/** The files a report attaches, named by their PC paths; the first one that can't go says why. */
export async function readReportFiles(paths: string[], folders: HostFolder[]): Promise<Outcome<AttachmentFile[]>> {
  const read = await Promise.all(paths.map((path) => readHostFile(path, folders)));
  const refused = read.find((file) => !file.ok);

  if (refused && !refused.ok) {
    return refused;
  }

  const files = read.flatMap((file) => (file.ok ? [file.value] : []));
  const problem = totalProblem(files) ?? files.map(fileProblem).find((found) => found !== null);

  return problem ? { ok: false, error: problem } : { ok: true, value: files };
}

// Each file is within the same limit on its own: the reader refuses a bigger one unread.
function totalProblem(files: AttachmentFile[]): string | null {
  const bytes = files.reduce((total, file) => total + file.bytes.length, 0);

  return bytes > MAX_ATTACHMENT_BYTES ? `The attachments are larger than ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB in all.` : null;
}

function fileProblem({ fileName, contentType }: AttachmentFile): string | null {
  if (fileName.length > REPORT_LIMITS.fileName || CONTROL_CHARACTER.test(fileName)) {
    return `A file's name is at most ${REPORT_LIMITS.fileName} characters on one line: ${fileName}`;
  }

  if (fileName.toLowerCase() === REPORT_FILE) {
    return `${fileName} is the report's own file: attach yours under another name.`;
  }

  return MEDIA_TYPES.has(contentType) ? null : `${fileName}: a report attaches png, jpg, txt, log or json files.`;
}
