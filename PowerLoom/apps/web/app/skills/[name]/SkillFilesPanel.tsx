import Link from "next/link";
import type { SkillUsedFile } from "@/app/agents/skills/models/SkillUsedFile";
import { Panel } from "@/components/Panel";
import { formatBytes, formatTokens } from "@/lib/format";

// The files a skill links or keeps in its folder, each opening in the viewer.
export function SkillFilesPanel({ files, hrefOf }: { files: SkillUsedFile[]; hrefOf: (path: string) => string }) {
  if (files.length === 0) {
    return null;
  }

  return (
    <Panel title={<span>Files <small>linked from the SKILL.md or kept in its folder, as saved</small></span>} table>
      <table className="data-table vault-table skill-files-table">
        <thead>
          <tr><th>File</th><th className="col-size num">Size</th><th className="col-tokens num">~Tokens</th><th className="col-status">State</th></tr>
        </thead>
        <tbody>
          {files.map((file) => <FileRow key={file.path} file={file} href={hrefOf(file.path)} />)}
        </tbody>
      </table>
    </Panel>
  );
}

function FileRow({ file, href }: { file: SkillUsedFile; href: string }) {
  const isMissing = file.size === null;

  return (
    <tr>
      <td className="title">{isMissing ? <span className="mono">{file.path}</span> : <Link href={href} className="mono" scroll={false}>{file.path}</Link>}</td>
      <td className="col-size num">{file.size === null ? "–" : formatBytes(file.size)}</td>
      <td className="col-tokens num">{file.tokens === null ? "–" : formatTokens(file.tokens)}</td>
      <td className="col-status"><FileState isMissing={isMissing} isLinked={file.isLinked} /></td>
    </tr>
  );
}

function FileState({ isMissing, isLinked }: { isMissing: boolean; isLinked: boolean }) {
  if (isMissing) {
    return <span className="result-error">missing</span>;
  }

  return isLinked ? <span>linked</span> : <span className="muted">not linked</span>;
}
