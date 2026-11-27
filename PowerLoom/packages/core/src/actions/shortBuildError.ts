const MAX_CHARACTERS = 500;
// An absolute path of two or more parts, as a path or a file URL; not the path of a web address or a relative one.
const HOST_PATH = /(?<![\w.:/\\-])(?:file:\/\/\/?)?(?:[A-Za-z]:)?(?:[\\/][^\s\\/:'"`()<>,;]+){2,}[\\/]?/g;
// A file's own name says which file failed; a folder's (a build or staging folder) says nothing.
const FILE_NAME = /^[^.].*\.[A-Za-z0-9]+$/;

// A build error as a caller of the list reads it: no folders of the host that built it, and no longer than a screen.
export function shortBuildError(error: string): string {
  const named = error.replace(HOST_PATH, fileNameOf);

  return named.length <= MAX_CHARACTERS ? named : `${named.slice(0, MAX_CHARACTERS)}…`;
}

function fileNameOf(path: string): string {
  const name = path.split(/[\\/]/).filter(Boolean).at(-1) ?? "";

  return FILE_NAME.test(name) ? name : "…";
}
