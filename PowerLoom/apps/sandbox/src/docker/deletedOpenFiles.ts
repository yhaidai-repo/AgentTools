// A file deleted while a process holds it open keeps its disk blocks, and no du sees it. Its descriptor under /proc names it "<path> (deleted)", and so does a
// mapping in /proc/<pid>/maps for a file that is only mapped (descriptor closed, pages still written through the mapping).
// One python3 process (the image's, like du an exec that needs no fork, so a full process table does not hide anything) adds up the allocated blocks of every such
// regular file under the folders, each file once however many descriptors and mappings hold it (keyed by device and inode), and prints the bytes. A mapping's file is
// read through /proc/<pid>/map_files when the kernel lets the sandbox user, else counted as the mapped length. A process it may not look into (root's init) holds none of
// the sandbox user's files; any other failure ends it with a non-zero exit code, which the caller takes as a failed measurement.
export const DELETED_OPEN_SCRIPT = `
import os, stat, sys

folders = tuple(folder.rstrip("/") + "/" for folder in sys.argv[1:])
sizes = {}
LOOKUP_ERRORS = (FileNotFoundError, ProcessLookupError, PermissionError)


def key_of(info):
    return (os.major(info.st_dev), os.minor(info.st_dev), info.st_ino)


def listing(path):
    try:
        return os.listdir(path)
    except LOOKUP_ERRORS:
        return []


def held_file(path):
    try:
        target = os.readlink(path)

        if not target.endswith(" (deleted)") or not target.startswith(folders):
            return None

        info = os.stat(path)
    except (FileNotFoundError, ProcessLookupError):
        return None

    return info if stat.S_ISREG(info.st_mode) else None


def remember(key, size):
    sizes[key] = max(size, sizes.get(key, 0))


def descriptors(pid):
    for name in listing(f"/proc/{pid}/fd"):
        info = held_file(f"/proc/{pid}/fd/{name}")

        if info is not None:
            remember(key_of(info), info.st_blocks * 512)


def mapped_size(pid, span, fallback):
    try:
        return os.stat(f"/proc/{pid}/map_files/{span}").st_blocks * 512
    except OSError:
        return fallback


def mappings(pid):
    try:
        lines = open(f"/proc/{pid}/maps").read().splitlines()
    except LOOKUP_ERRORS:
        return

    for line in lines:
        parts = line.split(None, 5)

        if len(parts) < 6 or not parts[5].endswith(" (deleted)") or not parts[5].startswith(folders):
            continue

        start, end = (int(address, 16) for address in parts[0].split("-"))
        major, minor = (int(number, 16) for number in parts[3].split(":"))
        remember((major, minor, int(parts[4])), mapped_size(pid, parts[0], end - start))


for pid in filter(str.isdigit, os.listdir("/proc")):
    descriptors(pid)
    mappings(pid)

print(sum(sizes.values()))
`;

/** The bytes the script printed; NaN when it printed no number. */
export function deletedOpenBytes(output: string): number {
  return Number.parseInt(output.trim(), 10);
}
